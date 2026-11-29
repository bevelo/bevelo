// Small source scanner shared by the composition-surface and adapter checks.
//
// The files scanned here are the kit's own and written in one style. A scanner a
// reader can follow beats a dependency the checks would have to carry, but the
// scanner itself must have one owner so every check reads slots the same way.

/** Skip whitespace and comments; the index of the next code character. */
export function skipTrivia(text, at) {
  let i = at;
  for (;;) {
    if (i >= text.length) return i;
    const ch = text[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
      continue;
    }
    return i;
  }
}

/** The index just past the string literal that starts at `at`. */
export function skipString(text, at) {
  const quote = text[at];
  let i = at + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    i += 1;
  }
  return text.length;
}

/** The index just past the template literal that starts at `at`. */
export function skipTemplate(text, at) {
  let i = at + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === "`") return i + 1;
    if (text[i] === "$" && text[i + 1] === "{") {
      i = skipExpression(text, i + 2, ["}"]);
      if (text[i] === "}") i += 1;
      continue;
    }
    i += 1;
  }
  return text.length;
}

/**
 * The index of the first character at bracket depth 0 that is one of `stops`, or the
 * closing bracket that ends the enclosing expression. Strings, template literals and
 * comments are stepped over whole, so a comma inside one never stops the scan.
 */
export function skipExpression(text, at, stops) {
  let i = at;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
      continue;
    }
    if (ch === "`") {
      i = skipTemplate(text, i);
      continue;
    }
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      i = skipTrivia(text, i);
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return i;
      depth -= 1;
      i += 1;
      continue;
    }
    if (depth === 0 && stops.includes(ch)) return i;
    i += 1;
  }
  return text.length;
}

/** The value of the string literal that starts at `at`, or undefined. */
export function stringLiteral(text, at) {
  const start = skipTrivia(text, at);
  if (text[start] !== '"' && text[start] !== "'") return undefined;
  return text.slice(start + 1, skipString(text, start) - 1);
}

/**
 * The keys of the object literal that starts at `start` (text[start] === "{").
 *
 * A key is a quoted name, a plain identifier, or a shorthand property. Computed
 * keys and spreads are skipped: they cannot name a role.
 */
export function objectKeys(text, start) {
  const keys = [];
  let i = skipTrivia(text, start + 1);
  for (;;) {
    i = skipTrivia(text, i);
    if (i >= text.length || text[i] === "}") break;
    if (text[i] === ",") {
      i += 1;
      continue;
    }
    if (text.startsWith("...", i)) {
      i = skipExpression(text, i + 3, [","]);
      continue;
    }
    let key;
    if (text[i] === '"' || text[i] === "'") {
      key = stringLiteral(text, i);
      i = skipString(text, i);
    } else if (text[i] === "[") {
      key = undefined;
      i = skipExpression(text, i + 1, ["]"]);
      if (text[i] === "]") i += 1;
    } else {
      let end = i;
      let name = "";
      while (end < text.length && /[\w$]/u.test(text[end])) {
        name += text[end];
        end += 1;
      }
      key = name === "" ? undefined : name;
      i = end;
    }
    i = skipTrivia(text, i);
    if (text[i] === ":") {
      if (key !== undefined) keys.push(key);
      i = skipExpression(text, i + 1, [","]);
      continue;
    }
    // A shorthand property is a role too — `createParts(primitive, { title })` — but
    // a method (`part(...) {}`) is not, so the key only counts when what follows is a
    // comma or the object's own closing brace.
    if (key !== undefined) keys.push(key);
    if (i < text.length && text[i] !== "}" && text[i] !== ",") {
      i = skipExpression(text, i, [","]);
    }
  }
  return keys;
}

/**
 * The slots a primitive declares: the keys of its `slots` value.
 *
 * `slots` is either an arrow returning an object literal (`=> ({ ... })`) or a body
 * that builds one and returns it; both are read. A family that adds slots after the
 * base literal — `if (config.alert) { slots["cancel"] = {...} }` — declares them by
 * assignment, which is read too.
 */
export function primitiveSlots(source) {
  const at = source.search(/^  slots:/mu);
  if (at === -1) return [];
  let i = at + "  slots:".length;
  i = skipTrivia(source, i);
  // The parameter list, if the property is a function.
  const arrow = source.indexOf("=>", i);
  if (arrow === -1) return [];
  i = skipTrivia(source, arrow + 2);
  // `=> ({ ... })`: the literal is what the arrow returns.
  if (source[i] === "(") {
    const inner = skipTrivia(source, i + 1);
    if (source[inner] === "{") return objectKeys(source, inner);
    i = skipTrivia(source, skipExpression(source, i + 1, [")"]) + 1);
  }
  if (source[i] !== "{") return [];
  // A function body: the literal it returns, plus the slots it assigns after it.
  const bodyStart = i;
  let literal = -1;
  let depth = 0;
  let j = i;
  while (j < source.length) {
    const ch = source[j];
    if (ch === '"' || ch === "'") {
      j = skipString(source, j);
      continue;
    }
    if (ch === "`") {
      j = skipTemplate(source, j);
      continue;
    }
    if (ch === "/" && (source[j + 1] === "/" || source[j + 1] === "*")) {
      j = skipTrivia(source, j);
      continue;
    }
    if (ch === "{") {
      depth += 1;
      j += 1;
      continue;
    }
    if (ch === "}") {
      depth -= 1;
      j += 1;
      if (depth === 0) break;
      continue;
    }
    if (depth === 1 && literal === -1) {
      if (source.startsWith("return ", j)) {
        const at = skipTrivia(source, j + "return ".length);
        if (source[at] === "{") literal = at;
      } else if (/^const\s+slots\b/u.test(source.slice(j, j + 16))) {
        let k = j;
        while (k < source.length && source[k] !== "{") {
          if (source[k] === "=" && source[k + 1] !== ">") {
            const at = skipTrivia(source, k + 1);
            if (source[at] === "{") {
              literal = at;
              break;
            }
          }
          k += 1;
        }
      }
    }
    j += 1;
  }
  const names = literal === -1 ? [] : objectKeys(source, literal);
  const body = source.slice(bodyStart, j);
  for (const match of body.matchAll(/\bslots\s*\[\s*"([^"]+)"\s*\]\s*=/gu)) {
    names.push(match[1]);
  }
  return [...new Set(names)];
}

