/**
 * The kit's design tokens, parsed out of packages/styles/src/tokens.css.
 *
 * Ported from the reference docs' lib/css-variables.ts + lib/plain-tokens.ts
 * (/Users/milo/work/ui-sdk-repo/apps/docs/lib). Those two describe a component's
 * runtime CSS variables, authored and checked against core. This app has no
 * component-scoped variables to document yet; what it does have is the token
 * file, and a host theming the kit needs to read it. So the ported idea — one
 * table of name and value, derived from the real declarations rather than
 * retyped — is applied to the token file.
 *
 * The file is read as text at build time (Vite's ?raw import, the same channel
 * lib/reference.ts uses for manifests), not fetched and not copied. That matters
 * for the values: the production build runs the stylesheet through Lightning CSS,
 * which compiles every light-dark() pair into a pair of --lightningcss-*
 * variables, so the built CSS no longer says what the source says. Reading the
 * source keeps the declaration the host edits, and the page still cannot drift:
 * a token added, renamed or re-valued in the package appears on the next build
 * with no second edit here.
 */

// The token file itself, inlined at build time. The path is the package source,
// so the page reads the declarations the host reads.
// @ts-expect-error -- Vite's ?raw import; vite/client types are not installed in this app.
import tokensCss from "../../../../packages/styles/src/tokens.css?raw";

/** One declaration from the token file. */
export interface Token {
  readonly name: string;
  /** The declaration as written, e.g. "light-dark(#171717, #dedcd7)". */
  readonly value: string;
  /** The value with every light-dark() pair resolved to its light half. */
  readonly light: string;
  /** The value with every light-dark() pair resolved to its dark half. */
  readonly dark: string;
  /** Whether the two halves differ, i.e. whether the token is themed at all. */
  readonly themed: boolean;
  /** The token this one forwards to, for the aliases at the end of the file. */
  readonly alias: string | undefined;
  /** The family it belongs to, for grouping. */
  readonly family: string;
}

/** A group of tokens on the page. Authored: a comment is not in the CSSOM. */
export interface TokenFamily {
  readonly id: string;
  readonly title: string;
  /** What a host can decide with this group, in one sentence. */
  readonly text: string;
  readonly match: (name: string) => boolean;
}

const prefix = (value: string) => (name: string) => name.startsWith(value);

/**
 * The families of the token file, in the order a theme is usually decided:
 * colour, then the surfaces it is drawn on, then size and type, then motion.
 * Each match predicate reads the token name because the file's section comments
 * are not exposed by the CSSOM; the names are what those sections are named
 * after, and parseTokens assigns any name no family claims to "other" rather
 * than dropping it.
 */
export const TOKEN_FAMILIES: readonly TokenFamily[] = [
  {
    id: "colour",
    title: "Colour",
    text: "Semantic roles: ink is the text and the accent together, paper the page, surface-1 to 3 the steps a control lifts off it, line the borders, muted the secondary text, and danger the one red. Every one is a light-dark() pair, so a theme is chosen by color-scheme, not by a second class name.",
    match: prefix("--ui-color-"),
  },
  {
    id: "shadow",
    title: "Shadow",
    text: "Four steps: drop for a control at rest, drop-pressed for the same control held down, float for something above the page, 2 for a popup and 3 for a dialog. Each step is a light source plus a hairline ring, so a panel needs no border of its own.",
    match: prefix("--ui-shadow-"),
  },
  {
    id: "spacing",
    title: "Spacing",
    text: "A 4px-based scale in rem, so browser zoom and a host's root font size both scale it.",
    match: prefix("--ui-space-"),
  },
  {
    id: "radius",
    title: "Radius",
    text: "Four radii plus the pill: a row, a control, a surface, a popup.",
    match: prefix("--ui-radius-"),
  },
  {
    id: "border",
    title: "Border",
    text: "One width, so a control's border and the ring a shadow draws cannot disagree.",
    match: prefix("--ui-border-"),
  },
  {
    id: "stacking",
    title: "Stacking",
    text: "The three levels a component can sit at: the portal root, an anchored panel, and a modal layer.",
    match: prefix("--ui-z-"),
  },
  {
    id: "size",
    title: "Size",
    text: "Control heights and the row an item occupies, as drawn heights rather than font sizes. The text sizes that alias them are in the type group.",
    match: prefix("--ui-size-"),
  },
  {
    id: "type",
    title: "Type",
    text: "Two families, a fixed scale in px so a control and its text keep their leading, the leading itself (control padding is computed from it), and the three weights.",
    match: (name) =>
      name.startsWith("--ui-font-") ||
      name.startsWith("--ui-text-") ||
      name.startsWith("--ui-leading") ||
      name.startsWith("--ui-line-") ||
      name.startsWith("--ui-weight-"),
  },
  {
    id: "motion",
    title: "Motion",
    text: "One duration for every pointer-driven state change and every panel that appears, and two easings that separate a response to the user from something arriving. Reduced motion sets the duration itself to 0s, so every transition declared against it is already off.",
    match: (name) => name.startsWith("--ui-duration") || name.startsWith("--ui-ease-"),
  },
];

const familyOf = (name: string) =>
  TOKEN_FAMILIES.find((family) => family.match(name))?.id ?? "other";

/** Splits one comma-separated argument list, keeping nested parens together. */
function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const character of text) {
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
    }
    if (character === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim() !== "") {
    parts.push(current.trim());
  }
  return parts;
}

/**
 * Replaces every light-dark(a, b) call with the half that the theme asks for,
 * so a value with one pair, several pairs, or a pair inside a shadow all
 * resolve the same way.
 */
export function resolveTheme(value: string, theme: "light" | "dark"): string {
  const marker = "light-dark(";
  let out = "";
  let index = 0;
  while (index < value.length) {
    const start = value.indexOf(marker, index);
    if (start === -1) {
      out += value.slice(index);
      break;
    }
    out += value.slice(index, start);
    let depth = 0;
    let end = start + marker.length;
    for (; end < value.length; end += 1) {
      const character = value[end];
      if (character === "(") {
        depth += 1;
      } else if (character === ")") {
        if (depth === 0) {
          break;
        }
        depth -= 1;
      }
    }
    const halves = splitArguments(value.slice(start + marker.length, end));
    out += theme === "light" ? (halves[0] ?? "") : (halves[1] ?? halves[0] ?? "");
    index = end + 1;
  }
  return out.trim();
}

/** The token a var() references, if the value is nothing but that reference. */
export function aliasTarget(value: string): string | undefined {
  const found = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim());
  return found?.[1];
}

/**
 * Whether a value is a colour a swatch can show. A var() alias is not, on its
 * own: the page resolves the alias first, because the token that holds the
 * colour is the one the swatch is for.
 */
export function isColour(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === "" || aliasTarget(trimmed) !== undefined) {
    return false;
  }
  return (
    /^#[0-9a-f]{3,8}$/iu.test(trimmed) ||
    /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/iu.test(trimmed) ||
    trimmed === "transparent" ||
    trimmed === "currentColor"
  );
}

/** The :root blocks of a stylesheet, at the top level only. */
function rootBlocks(css: string): string[] {
  const blocks: string[] = [];
  let index = 0;
  while (index < css.length) {
    const open = css.indexOf("{", index);
    if (open === -1) {
      break;
    }
    const selector = css
      .slice(index, open)
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .trim();
    let depth = 1;
    let end = open + 1;
    for (; end < css.length && depth > 0; end += 1) {
      if (css[end] === "{") {
        depth += 1;
      } else if (css[end] === "}") {
        depth -= 1;
      }
    }
    const body = css.slice(open + 1, end - 1);
    // A conditional override (:root inside @media or @supports) has the at-rule
    // as its selector at the top level, so it is not the base declaration.
    if (selector === ":root" || selector.startsWith(":root,")) {
      blocks.push(body);
    }
    index = end;
  }
  return blocks;
}

/** One block of declarations as name/value pairs. */
function declarations(source: string): { name: string; value: string }[] {
  // The file's comments sit between declarations, inside the :root block, so
  // they have to go before the block is split: otherwise the comment in front of
  // a declaration ends up as part of its name.
  const body = source.replace(/\/\*[\s\S]*?\*\//gu, "");
  const out: { name: string; value: string }[] = [];
  let depth = 0;
  let current = "";
  const push = () => {
    const colon = current.indexOf(":");
    if (colon === -1) {
      current = "";
      return;
    }
    const name = current.slice(0, colon).trim();
    const value = current.slice(colon + 1).trim();
    if (name.startsWith("--ui-") && value !== "") {
      out.push({ name, value });
    }
    current = "";
  };
  for (const character of body) {
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
    }
    if (character === ";" && depth === 0) {
      push();
      continue;
    }
    current += character;
  }
  push();
  return out;
}

/**
 * Every token in one stylesheet's text, in declaration order: the light and dark
 * halves resolved, whether it is themed, what it forwards to, and its family.
 */
export function parseTokens(css: string): Token[] {
  const tokens: Token[] = [];
  const seen = new Set<string>();
  for (const block of rootBlocks(css)) {
    for (const { name, value } of declarations(block)) {
      if (seen.has(name)) {
        continue;
      }
      seen.add(name);
      const light = resolveTheme(value, "light");
      const dark = resolveTheme(value, "dark");
      tokens.push({
        name,
        value,
        light,
        dark,
        themed: light !== dark,
        alias: aliasTarget(value),
        family: familyOf(name),
      });
    }
  }
  return tokens;
}

/**
 * Every --ui-* token the file declares, in declaration order, parsed once: the
 * file is a module constant, so the page has nothing to recompute.
 */
export const TOKENS: readonly Token[] = parseTokens(tokensCss);

/** The tokens of one family, in declaration order. */
export function tokensOf(tokens: readonly Token[], family: string): Token[] {
  return tokens.filter((token) => token.family === family);
}
