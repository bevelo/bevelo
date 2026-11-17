#!/usr/bin/env node
// Generate the custom elements from the components' own schemas.
//
// This is the deliverable @ui-kit/web was missing: the reference ships 121
// hand-written element files, and the capability list behind them (attribute
// reflection, coercion, events, slots, lifecycle) is the same for every
// component. Hand-writing that per component is how the reference's element files
// drift from its components — a prop added in core is an attribute nobody wired.
//
// What the generator reads, and why it is the source of truth:
//
//   - the factory, from "export const <name> = defineComponent({ ... })";
//   - the component name, from the "name: ..." field (the tag is "ui-" + name);
//   - the prop schema, from the props: object — inline, the "const <x> = {...}" a
//     component declares once and passes by name, or a spread of one (the dialog
//     family's configurations inherit its props), resolved from the same file or
//     from a relative module the file imports the schema from;
//   - each prop's kind from prop.<kind>(...), and the type argument of a data
//     prop, which is the only place a value that has a number form is
//     distinguishable from one that does not (types are erased at runtime);
//   - the aliases a callback lists (aliasedAs("onPress")), so an alias prop is
//     not mistaken for an event of its own.
//
// What it writes, per component: one file that states the tag, the attributes
// with their coercions, and the events with their names, and calls
// defineElement. Everything behavioural — reflection, the change queue, the event
// payload, hydration — lives in src/runtime and in src/element.ts, so a
// regenerated file is data, and a generator change is a one-place change.
//
// Why this is a script rather than a build plugin: the repo's other generated
// files (the Vue/Solid/Svelte wrappers) are produced the same way — run by hand,
// committed, and checked into review as a diff. A build-time generator hides the
// output from the reviewer, which is the one thing a code generator must not do.
//
// Run: node scripts/generate-elements.mjs [--check]
//   --check  compare instead of write; exits 1 when a committed file is stale.
//
// The list is deliberately a shortlist, not every component: it is the proof the
// generator works (six of these have behaviour tests, the rest prove the table is
// general). Adding a component is one line here plus a regeneration.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.resolve(here, "..");
const root = path.resolve(packageDir, "..", "..");
const componentsDir = path.join(root, "packages", "core", "src", "components");
const outDir = path.join(packageDir, "src", "elements");

/**
 * The components this distribution ships, in the order the distribution names
 * them.
 *
 * "badge" and "card" are the two the distribution names that this list cannot
 * carry yet: their components landed in core in the same wave, but core
 * publishes no "badge" or "card" subpath, and a generated element imports its
 * component through a subpath so a host's bundler can drop the ones it does not
 * use. "toggle" and "textarea" stand in their place so the count is the twenty
 * the distribution promised; "sheet" is the twenty-first, added when the sheet
 * moved out of the React package and into core, which is what gave it the
 * subpath this generator imports. When badge's and card's subpaths exist,
 * swapping them in is two lines here plus a regeneration, which is the whole
 * point of the generator.
 */
const COMPONENTS = [
  "button",
  "input",
  "switch",
  "checkbox",
  "slider",
  "select",
  "dialog",
  "popover",
  "tooltip",
  "tabs",
  "accordion",
  "menu",
  "progress",
  "meter",
  "avatar",
  "toggle",
  "textarea",
  "toast",
  "field",
  "separator",
  "sheet",
];

/**
 * focusableWhenDisabled -> focusable-when-disabled, the same rule
 * src/runtime/coercion.ts applies. This script cannot import TypeScript, so the
 * rule is written twice; the elements test pins the runtime side of it, and a
 * disagreement shows up there as a missing observed attribute.
 */
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

const pascal = (name) => name.replace(/(^|-)([a-z0-9])/g, function (all, lead, letter) {
  return letter.toUpperCase();
});

/** Whitespace and comments, skipped. Nothing below reads a comment as syntax. */
function skipTrivia(text, index) {
  let cursor = index;
  while (cursor < text.length) {
    const char = text[cursor];
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      cursor += 1;
      continue;
    }
    if (char === "/" && text[cursor + 1] === "/") {
      while (cursor < text.length && text[cursor] !== "\n") cursor += 1;
      continue;
    }
    if (char === "/" && text[cursor + 1] === "*") {
      cursor += 2;
      while (cursor < text.length && !(text[cursor] === "*" && text[cursor + 1] === "/")) cursor += 1;
      cursor += 2;
      continue;
    }
    break;
  }
  return cursor;
}

/** The string literal starting at index, as its raw value. */
function readString(text, index) {
  const quote = text[index];
  let cursor = index + 1;
  while (cursor < text.length && text[cursor] !== quote) {
    if (text[cursor] === "\\") cursor += 1;
    cursor += 1;
  }
  return { value: text.slice(index + 1, cursor), end: cursor + 1 };
}

/**
 * The expression starting at index, up to the comma or closing bracket that
 * belongs to its own level.
 *
 * Brackets, braces, parentheses and one level of angle brackets are tracked,
 * because a prop's default is a literal but its type argument is TypeScript:
 * prop.fn<(a: string, b: number) => void>() has commas everywhere and none of
 * them end the entry.
 */
function readExpression(text, index) {
  const start = index;
  let cursor = index;
  let round = 0;
  let square = 0;
  let curly = 0;
  let angle = 0;
  while (cursor < text.length) {
    const char = text[cursor];
    const previous = text[cursor - 1];
    if (char === "\"" || char === "'" || char === String.fromCharCode(96)) {
      cursor = readString(text, cursor).end;
      continue;
    }
    if (char === "/" && text[cursor + 1] === "/") {
      while (cursor < text.length && text[cursor] !== "\n") cursor += 1;
      continue;
    }
    if (char === "/" && text[cursor + 1] === "*") {
      cursor += 2;
      while (cursor < text.length && !(text[cursor] === "*" && text[cursor + 1] === "/")) cursor += 1;
      cursor += 2;
      continue;
    }
    if (char === "(") round += 1;
    else if (char === ")") {
      if (round === 0 && square === 0 && curly === 0 && angle === 0) break;
      round -= 1;
    } else if (char === "[") square += 1;
    else if (char === "]") square -= 1;
    else if (char === "{") curly += 1;
    else if (char === "}") {
      if (round === 0 && square === 0 && curly === 0) break;
      curly -= 1;
    } else if (char === "<" && previous !== "=" && text[cursor + 1] !== "=") angle += 1;
    else if (char === ">" && previous !== "=") {
      if (angle > 0) angle -= 1;
    } else if (char === "," && round === 0 && square === 0 && curly === 0 && angle === 0) break;
    cursor += 1;
  }
  return { value: text.slice(start, cursor).trim(), end: cursor };
}

/** The entries of the object literal starting at index, in source order. */
function readObjectEntries(text, index) {
  const entries = [];
  let cursor = skipTrivia(text, index);
  if (text[cursor] !== "{") {
    throw new Error("expected an object literal");
  }
  cursor += 1;
  for (;;) {
    cursor = skipTrivia(text, cursor);
    if (text[cursor] === "}") {
      cursor += 1;
      break;
    }
    if (text[cursor] === ",") {
      cursor += 1;
      continue;
    }
    if (text[cursor] === "." && text[cursor + 1] === "." && text[cursor + 2] === ".") {
      // A spread of another schema is expanded before it is read (see
      // expandSpreads): the dialog family declares its props once and each
      // configuration spreads them, and that is a property the element should
      // inherit rather than a reason for the component to copy the list.
      cursor += 3;
      const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(cursor));
      if (name === null) {
        throw new Error("cannot read a spread at: " + text.slice(cursor, cursor + 40));
      }
      entries.push({ spread: name[0] });
      cursor += name[0].length;
      continue;
    }
    let key;
    if (text[cursor] === "\"" || text[cursor] === "'") {
      const read = readString(text, cursor);
      key = read.value;
      cursor = read.end;
    } else {
      const match = /^[A-Za-z_$][\w$]*/.exec(text.slice(cursor));
      if (match === null) {
        throw new Error("cannot read a prop name at: " + text.slice(cursor, cursor + 40));
      }
      key = match[0];
      cursor += key.length;
    }
    cursor = skipTrivia(text, cursor);
    if (text[cursor] === ":") cursor += 1;
    cursor = skipTrivia(text, cursor);
    const expression = readExpression(text, cursor);
    entries.push({ key: key, value: expression.value });
    cursor = expression.end;
  }
  return entries;
}

/** The balanced type argument of a prop.<kind> call, or undefined. */
function typeArgument(value) {
  const open = value.indexOf("<");
  if (open < 0) return undefined;
  let cursor = open + 1;
  let depth = 1;
  while (cursor < value.length && depth > 0) {
    const char = value[cursor];
    if (char === "<") depth += 1;
    else if (char === ">" && value[cursor - 1] !== "=") depth -= 1;
    cursor += 1;
  }
  return value.slice(open + 1, cursor - 1).trim();
}

/** One prop declaration as the generator needs it. */
function readProp(entry) {
  const match = /^prop\.(boolean|number|text|choice|fn|list|data)\b/.exec(entry.value);
  if (match === null) {
    throw new Error("prop \"" + entry.key + "\" is not a prop.<kind>() declaration: " + entry.value);
  }
  const aliases = [];
  for (const alias of entry.value.matchAll(/\.aliasedAs\(([^)]*)\)/g)) {
    for (const quoted of alias[1].matchAll(/"([^"]+)"|'([^']+)'/g)) {
      aliases.push(quoted[1] === undefined ? quoted[2] : quoted[1]);
    }
  }
  return { name: entry.key, kind: match[1], type: typeArgument(entry.value), aliases: aliases };
}

/** The statement ending at the next semicolon, which is how a type alias ends. */
function readStatement(source, index) {
  let cursor = index;
  let round = 0;
  let square = 0;
  let curly = 0;
  let angle = 0;
  while (cursor < source.length) {
    const char = source[cursor];
    const previous = source[cursor - 1];
    if (char === "\"" || char === "'") {
      cursor = readString(source, cursor).end;
      continue;
    }
    if (char === "(") round += 1;
    else if (char === ")") round -= 1;
    else if (char === "[") square += 1;
    else if (char === "]") square -= 1;
    else if (char === "{") curly += 1;
    else if (char === "}") curly -= 1;
    else if (char === "<" && previous !== "=" && source[cursor + 1] !== "=") angle += 1;
    else if (char === ">" && previous !== "=" && angle > 0) angle -= 1;
    else if (char === ";" && round === 0 && square === 0 && curly === 0 && angle === 0) break;
    cursor += 1;
  }
  return source.slice(index, cursor).trim();
}

/** A named type alias in the same file, resolved once. */
function readTypeAlias(source, name) {
  const pattern = new RegExp("(?:export\\s+)?type\\s+" + name + "\\s*=", "u");
  const match = pattern.exec(source);
  if (match === null) return undefined;
  return readStatement(source, match.index + match[0].length);
}

/**
 * How a data prop's string form reads, or undefined when it has none.
 *
 * "string | readonly string[] | null" has none: one attribute cannot be either a
 * name or a list without guessing, and the component's controlled/uncontrolled
 * distinction already lives in which prop carries the value. The rejected
 * alternative is joining the array form regardless, which would make
 * value="a,b" mean a list for a prop whose other member is a plain string.
 */
function dataCoercion(type, source, depth) {
  const level = depth === undefined ? 0 : depth;
  if (type === undefined || type === "") return "text";
  if (level > 3) return undefined;
  const withoutReadonly = type.replace(/\breadonly\s+/gu, "").replace(/\s+/gu, " ").trim();
  const parts = withoutReadonly
    .split("|")
    .map(function (part) { return part.trim(); })
    .filter(function (part) { return part !== "" && part !== "undefined" && part !== "null"; });
  if (parts.length === 0) return undefined;
  if (parts.length === 1) {
    const part = parts[0];
    if (part === "string") return "text";
    if (part === "number") return "number";
    if (part === "boolean") return "boolean";
    if (part === "string[]" || part === "Array<string>") return "list";
    if (/^"[^"]*"$|^'[^']*'$/.test(part)) return "text";
    if (/^\w+$/.test(part)) {
      const alias = readTypeAlias(source, part);
      return alias === undefined ? undefined : dataCoercion(alias, source, level + 1);
    }
    return undefined;
  }
  // Every member varying only in *how* it is written as text — a string, a list
  // of strings, string literals — reads as text: a string is a value of that
  // union, so handing the component the attribute's string is sound, and the
  // list member is the one markup cannot express (set it as a property).
  // Anything else mixed in, such as a number beside a string, would make the
  // attribute lie about which member it holds.
  for (const part of parts) {
    const textual =
      part === "string" || part === "string[]" || part === "Array<string>" || /^"[^"]*"$|^'[^']*'$/.test(part);
    if (!textual) return undefined;
  }
  return "text";
}

/** The coercion a prop's attribute carries, or undefined for a property-only prop. */
function coercionFor(prop, source) {
  switch (prop.kind) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "text":
    case "choice":
      return "text";
    case "data":
      return dataCoercion(prop.type, source);
    case "fn":
    case "list":
      return undefined;
  }
  return undefined;
}

/** onClick -> ui-click, the rule src/runtime/events.ts applies. */
function eventNameFor(propName) {
  return "ui-" + kebab(propName.replace(/^on/, ""));
}

/** The object literal a named schema is declared as in `source`, or undefined. */
function schemaIn(source, name) {
  const declaration = new RegExp("(?:export\\s+)?const\\s+" + name + "\\s*=\\s*\\{", "u").exec(
    source,
  );
  if (declaration === null) {
    return undefined;
  }
  return readObjectEntries(source, declaration.index + declaration[0].length - 1);
}

/** The module a named import in `source` comes from, or undefined. */
function importSourceOf(source, name) {
  const pattern = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/gu;
  for (const match of source.matchAll(pattern)) {
    const names = match[1].split(",").map(function (part) {
      return part.trim().replace(/^type\s+/u, "").split(/\s+as\s+/u)[0];
    });
    if (names.includes(name)) {
      return match[2];
    }
  }
  return undefined;
}

/** The file a relative specifier names, allowing the extension TypeScript omits. */
function fileFor(fromFile, specifier) {
  if (!specifier.startsWith(".")) {
    return undefined;
  }
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of [base + ".ts", path.join(base, "index.ts"), base]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Expands a `...schema` entry into the entries that schema declares, with the
 * rule an object literal has: a later entry for the same name wins, and it keeps
 * the position of the first.
 *
 * The schema is read from the same file's const, or from a const in a relative
 * module the file imports it from. Both are the shape core's component family
 * uses: alert-dialog and drawer spread dialogProps, so the family's props are
 * declared once and every configuration inherits them; the sheet does the same.
 * Reading the spread is what keeps that rule available to a component that is
 * generated, instead of forcing the component to copy a list that would drift.
 */
function expandSpreads(entries, source, filePath, depth) {
  const merged = new Map();
  for (const entry of entries) {
    if (entry.spread === undefined) {
      merged.set(entry.key, entry);
      continue;
    }
    if (depth >= 3) {
      throw new Error("spreads nested more than three deep are not generated: " + filePath);
    }
    const local = schemaIn(source, entry.spread);
    if (local !== undefined) {
      for (const inner of expandSpreads(local, source, filePath, depth + 1)) {
        merged.set(inner.key, inner);
      }
      continue;
    }
    const specifier = importSourceOf(source, entry.spread);
    const file = specifier === undefined ? undefined : fileFor(filePath, specifier);
    if (file === undefined) {
      throw new Error(
        "props spreads " + entry.spread + ", which is neither a const in this file nor a schema imported from a relative module: " + filePath,
      );
    }
    const innerSource = fs.readFileSync(file, "utf8");
    const schema = schemaIn(innerSource, entry.spread);
    if (schema === undefined) {
      throw new Error(
        "props spreads " + entry.spread + ", which " + file + " does not declare as a const object",
      );
    }
    for (const inner of expandSpreads(schema, innerSource, file, depth + 1)) {
      merged.set(inner.key, inner);
    }
  }
  return [...merged.values()];
}

/** The schema a props: declaration names, read from its absolute index. */
function readSchema(source, start, filePath) {
  const cursor = skipTrivia(source, start);
  if (source[cursor] === "{") {
    return expandSpreads(readObjectEntries(source, cursor), source, filePath, 0);
  }
  const reference = /^([A-Za-z_$][\w$]*)/.exec(source.slice(cursor));
  if (reference === null) {
    throw new Error("cannot read a props declaration at: " + source.slice(cursor, cursor + 40));
  }
  const declaration = new RegExp(
    "(?:export\\s+)?const\\s+" + reference[1] + "\\s*=\\s*\\{",
    "u",
  ).exec(source);
  if (declaration === null) {
    throw new Error(
      "props names " + reference[1] + ", which this file does not declare as an object",
    );
  }
  return expandSpreads(
    readObjectEntries(source, declaration.index + declaration[0].length - 1),
    source,
    filePath,
    0,
  );
}

/**
 * Everything one component contributes to its element.
 *
 * A callback prop is a report only when it is named on<Something>; the rest are
 * ports (anchor, renderRow, schedule) that a host hands in as properties and
 * that fire nothing. An alias prop is never an event of its own: it is the old
 * name of the canonical report, and the runtime folds it there.
 */
function describeComponent(fileName) {
  const file = path.join(componentsDir, fileName + ".ts");
  const source = fs.readFileSync(file, "utf8");
  // Two shapes exist in core: the export on the declaration, and the local
  // const re-exported at the end (switch does the second, because "switch" is a
  // reserved word). Both are read here rather than renaming the component.
  const factoryMatch = /(?:export\s+)?const ([A-Za-z_$][\w$]*)\s*=\s*defineComponent\(\{/u.exec(source);
  if (factoryMatch === null) {
    throw new Error(fileName + ": no <name> = defineComponent({...}) declaration");
  }
  const local = factoryMatch[1];
  let factory = local;
  if (!new RegExp("export\\s+const\\s+" + local + "\\b", "u").test(source)) {
    const reexport = new RegExp(
      "export\\s*\\{[^}]*\\b" + local + "\\s+as\\s+([A-Za-z_$][\\w$]*)[^}]*\\}",
      "u",
    ).exec(source);
    if (reexport === null) {
      throw new Error(fileName + ": " + local + " is not exported from the module");
    }
    factory = reexport[1];
  }
  const body = source.slice(factoryMatch.index);
  const nameMatch = /name:\s*"([^"]+)"/u.exec(body);
  if (nameMatch === null) {
    throw new Error(fileName + ": the definition declares no name");
  }
  const component = nameMatch[1];
  const propsMatch = /props:\s*/u.exec(body);
  if (propsMatch === null) {
    throw new Error(fileName + ": the definition declares no props");
  }
  const propsAt = factoryMatch.index + propsMatch.index + propsMatch[0].length;
  const props = readSchema(source, propsAt, file).map(readProp);

  const bindings = [];
  const events = [];
  const propertyOnly = [];
  for (const prop of props) {
    const coercion = coercionFor(prop, source);
    if (coercion !== undefined) {
      bindings.push({ name: prop.name, coercion: coercion });
      continue;
    }
    if (prop.kind === "fn" && /^on[A-Z]/u.test(prop.name)) {
      events.push({ name: prop.name, event: eventNameFor(prop.name) });
      continue;
    }
    propertyOnly.push(prop.name);
  }

  return {
    file: fileName,
    factory: factory,
    component: component,
    tag: "ui-" + component,
    className: "Ui" + pascal(component) + "Element",
    bindings: bindings,
    events: events,
    propertyOnly: propertyOnly,
  };
}

/** The file one component's element lives in. */
function renderElement(described) {
  const attributes = described.bindings.map(function (binding) {
    return "\`" + kebab(binding.name) + "\` (" + binding.coercion + ")";
  });
  const attributeList = attributes.length === 0 ? "none (every prop is a property)" : attributes.join(", ");
  const propertyList =
    described.propertyOnly.length === 0 ? "none" : "\`" + described.propertyOnly.join("\`, \`") + "\`";
  const reportsList = described.events.map(function (event) {
    return "\`" + event.name + "\` -> \`" + event.event + "\`";
  });
  const reportList = reportsList.length === 0 ? "none" : reportsList.join(", ");

  const bindings = described.bindings
    .map(function (binding) {
      return "    " + binding.name + ": \"" + binding.coercion + "\",\n";
    })
    .join("");
  const events =
    described.events.length === 0
      ? ""
      : "  events: {\n" +
        described.events
          .map(function (event) {
            return "    " + event.name + ": \"" + event.event + "\",\n";
          })
          .join("") +
        "  },\n";

  return (
    "// Generated by packages/web/scripts/generate-elements.mjs — edit the component\n" +
    "// or the generator, not this file.\n" +
    "//\n" +
    "// <" + described.tag + "> — the " + described.component + " component as a custom element.\n" +
    "//\n" +
    "// Attributes: " + attributeList + ".\n" +
    "// Properties (no faithful string form): " + propertyList + ".\n" +
    "// Reports: " + reportList + ".\n" +
    "//\n" +
    "// Content: light-DOM children are adopted into the component's content slot\n" +
    "// where it renders one. No shadow root is created: the kit's stylesheet is\n" +
    "// page-global (tokens on :root) and its DOM is queried by page code, both of\n" +
    "// which encapsulation would break.\n" +
    "//\n" +
    "// Importing this module defines the tag. On a host with no custom-element\n" +
    "// registry it defines nothing, which is what keeps the import safe on a server.\n" +
    "//\n" +
    "// @experimental — the generated distribution's shape may change in any minor\n" +
    "// release.\n" +
    "\n" +
    "import { " + described.factory + " as component } from \"@ui-kit/core/" + described.file + "\";\n" +
    "import { defineElement } from \"../runtime\";\n" +
    "\n" +
    "/** \`<" + described.tag + ">\`: the \`" + described.component + "\` component, bound to attributes and events. */\n" +
    "export const " + described.className + " = defineElement(component, {\n" +
    "  tag: \"" + described.tag + "\",\n" +
    "  bindings: {\n" +
    bindings +
    "  },\n" +
    events +
    "});\n"
  );
}

/** The module every generated element is re-exported from, for the package root. */
function renderAggregate(described) {
  const lines = described.map(function (entry) {
    return "export { " + entry.className + " } from \"./elements/" + entry.file + "\";\n";
  });
  return (
    "// Generated by packages/web/scripts/generate-elements.mjs — edit the component\n" +
    "// or the generator, not this file.\n" +
    "//\n" +
    "// Every element in the distribution, in generation order. Importing this module\n" +
    "// defines all of them; a host that wants one imports its own module\n" +
    "// (the per-element subpaths) and pays for that one alone.\n" +
    "//\n" +
    "// @experimental — the generated distribution's shape may change in any minor\n" +
    "// release.\n" +
    "\n" +
    lines.join("")
  );
}

const described = COMPONENTS.map(describeComponent);
const outputs = new Map();
for (const entry of described) {
  outputs.set(path.join(outDir, entry.file + ".ts"), renderElement(entry));
}
outputs.set(path.join(packageDir, "src", "elements.ts"), renderAggregate(described));

const check = process.argv.includes("--check");
let stale = 0;
for (const [file, content] of outputs) {
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
  if (current === content) continue;
  if (check) {
    stale += 1;
    console.error("stale: " + path.relative(root, file));
    continue;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

if (check && stale > 0) {
  console.error(
    "\n" + stale + " generated file(s) are stale. Run: node packages/web/scripts/generate-elements.mjs",
  );
  process.exit(1);
}

const bindings = described.reduce(function (total, entry) {
  return total + entry.bindings.length;
}, 0);
const events = described.reduce(function (total, entry) {
  return total + entry.events.length;
}, 0);
console.log(
  (check ? "checked" : "generated") +
    " " + described.length + " elements, " + bindings + " attribute bindings, " + events +
    " events, in packages/web/src/elements",
);
