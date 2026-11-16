#!/usr/bin/env node
// Generates the reference pages' data, and the changelog page, from their sources.
//
// The Vite docs app (apps/docs) is the repo's first docs surface; this one is the
// docs site now. Three of its reference pages are data rather than prose - Tokens
// reads packages/styles/src/tokens.css, Data attributes reads the attribute and
// part contract, Changelog is CHANGELOG.md - so this script derives the same
// facts from the same files instead of a second copy that can drift:
//
// - tokens.json          from packages/styles/src/tokens.css, parsed here
// - data-attributes.json from apps/docs/src/lib/data-attributes.ts, the module
//                        both docs apps read (imported through scripts/ts-hooks.mjs,
//                        so the authored meanings have one home, not two)
// - content/docs/changelog.mdx from CHANGELOG.md, converted to MDX
//
// The single source is deliberate: when the Vite app retires, lib/data-attributes.ts
// moves to a package and this import becomes a package import; until then the
// generator is the one place that knows the two apps share it.
//
// Run by the build and dev scripts before Vite starts; also runnable alone with
// "pnpm --filter @ui-kit/docs-tanstack generate".

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "./ts-hooks.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const repoDir = join(appDir, "..", "..");
const generatedDir = join(appDir, "src", "generated", "reference");
const contentDir = join(appDir, "src", "content", "docs");

mkdirSync(generatedDir, { recursive: true });

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/** The token families, in the order a theme is usually decided. */
const TOKEN_FAMILIES = [
  {
    id: "colour",
    title: "Colour",
    text: "Semantic roles: ink is text and accent together, paper the page, surface-1 to 3 the steps a control lifts off it, line the borders, muted the secondary text, danger the one red. Each is a light-dark() pair, so a theme is chosen by color-scheme rather than a second class.",
    match: (name) => name.startsWith("--ui-color-"),
  },
  {
    id: "shadow",
    title: "Shadow",
    text: "Four steps: drop at rest, drop-pressed while held, float above the page, 2 for a popup and 3 for a dialog. Each is a light source plus a hairline ring, so a panel needs no border of its own.",
    match: (name) => name.startsWith("--ui-shadow-"),
  },
  {
    id: "spacing",
    title: "Spacing",
    text: "A 4px-based scale in rem, so browser zoom and a host's root font size both scale it.",
    match: (name) => name.startsWith("--ui-space-"),
  },
  {
    id: "radius",
    title: "Radius",
    text: "Four radii plus the pill: a row, a control, a surface, a popup.",
    match: (name) => name.startsWith("--ui-radius-"),
  },
  {
    id: "border",
    title: "Border",
    text: "One width, so a control's border and the ring a shadow draws cannot disagree.",
    match: (name) => name.startsWith("--ui-border-"),
  },
  {
    id: "stacking",
    title: "Stacking",
    text: "The three levels a component can sit at: the portal root, an anchored panel, and a modal layer.",
    match: (name) => name.startsWith("--ui-z-"),
  },
  {
    id: "size",
    title: "Size",
    text: "Control heights and the row an item occupies, as drawn heights rather than font sizes. The text sizes that alias them are in the type group.",
    match: (name) => name.startsWith("--ui-size-"),
  },
  {
    id: "type",
    title: "Type",
    text: "Two families, a fixed scale in px so a control and its text keep their leading, the leading itself, and the three weights.",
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
    text: "One duration for every pointer-driven state change and every panel that appears, and two easings: a response to the user, and something arriving.",
    match: (name) => name.startsWith("--ui-duration") || name.startsWith("--ui-ease-"),
  },
];

const familyOf = (name) => TOKEN_FAMILIES.find((family) => family.match(name))?.id ?? "other";

/** Splits one comma-separated argument list, keeping nested parens together. */
function splitArguments(text) {
  const parts = [];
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

/** Replaces every light-dark(a, b) call with the half a theme asks for. */
function resolveTheme(value, theme) {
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
function aliasTarget(value) {
  return /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim())?.[1];
}

/** Whether a value is a colour a swatch can show (an alias is resolved first). */
function isColour(value) {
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
function rootBlocks(css) {
  const blocks = [];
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
    if (selector === ":root" || selector.startsWith(":root,")) {
      blocks.push(body);
    }
    index = end;
  }
  return blocks;
}

/** One block of declarations as name/value pairs, comments removed first. */
function declarations(source) {
  const body = source.replace(/\/\*[\s\S]*?\*\//gu, "");
  const out = [];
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

/** Every --ui-* token the token file declares, in declaration order. */
function parseTokens(css) {
  const tokens = [];
  const seen = new Set();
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
        alias: aliasTarget(value) ?? null,
        family: familyOf(name),
        // Whether the light and dark halves are colours a swatch can paint. The
        // page decides the alias first, so an alias row shows no swatch of its
        // own unless it forwards from a colour.
        colour: { light: isColour(light), dark: isColour(dark) },
      });
    }
  }
  return tokens;
}

const tokensCss = readFileSync(join(repoDir, "packages", "styles", "src", "tokens.css"), "utf8");
const tokens = parseTokens(tokensCss);
writeFileSync(
  join(generatedDir, "tokens.json"),
  JSON.stringify(
    {
      source: "packages/styles/src/tokens.css",
      families: TOKEN_FAMILIES.map(({ id, title, text }) => ({ id, title, text })),
      tokens,
    },
    null,
    2,
  ) + "\n",
);
console.log("generate-reference: " + tokens.length + " tokens, " + TOKEN_FAMILIES.length + " families");

// ---------------------------------------------------------------------------
// Data attributes and parts
// ---------------------------------------------------------------------------

// The Vite docs app's module holds the authored meanings (what an attribute is
// for is a decision, not a fact) plus the per-component lists and the parts the
// parallel parts/script derives from the component sources. Importing it keeps
// one copy of the prose; if it cannot load - a sibling agent mid-edit, a broken
// generated parts file - the pages still build, with an empty table and a note,
// rather than failing the site.
let contract = { families: [], attributes: {}, components: {}, parts: [] };
try {
  const module = await import(join(appDir, "..", "docs", "src", "lib", "data-attributes.ts"));
  contract = {
    families: module.FAMILIES.map(({ id, title, text }) => ({ id, title, text })),
    attributes: Object.fromEntries(
      Object.entries(module.ATTRIBUTES).map(([name, meaning]) => [
        name,
        { family: meaning.family, text: meaning.text, values: meaning.values ?? [] },
      ]),
    ),
    components: module.COMPONENT_ATTRIBUTES,
    parts: module.COMPONENT_PARTS.map((row) => ({ component: row.component, parts: row.parts })),
  };
  console.log(
    "generate-reference: " +
      Object.keys(contract.attributes).length +
      " attributes, " +
      Object.keys(contract.components).length +
      " components, " +
      contract.parts.length +
      " components with parts",
  );
} catch (error) {
  console.warn("generate-reference: data-attributes data unavailable: " + error.message);
}

writeFileSync(join(generatedDir, "data-attributes.json"), JSON.stringify(contract, null, 2) + "\n");

// ---------------------------------------------------------------------------
// Changelog
// ---------------------------------------------------------------------------

/**
 * Escapes the characters MDX reads as code in prose, leaving fenced blocks and
 * inline code spans alone: the file is Markdown written for GitHub, and the two
 * parsers disagree only about braces and angle brackets in text.
 */
function mdxSafe(markdown) {
  const lines = markdown.split("\n");
  let fenced = false;
  return lines
    .map((line) => {
      if (/^\s*(?:~~~|\x60\x60\x60)/u.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) {
        return line;
      }
      // Odd backtick runs toggle an inline code span; text inside one is literal.
      const parts = line.split(/(\x60+)/u);
      let inCode = false;
      return parts
        .map((part) => {
          if (/^\x60+$/u.test(part)) {
            inCode = !inCode;
            return part;
          }
          return inCode ? part : part.replaceAll("{", "\\{").replaceAll("}", "\\}").replaceAll("<", "\\<");
        })
        .join("");
    })
    .join("\n");
}

const changelog = readFileSync(join(repoDir, "CHANGELOG.md"), "utf8");
// The page's own frontmatter carries the title, so the file's h1 would be a
// second one; every other heading keeps the depth it was written at.
const body = changelog.replace(/^#\s+Changelog\s*$/mu, "").trim();
const milestones = [...changelog.matchAll(/^##\s+(.+)$/gmu)].map((match) => match[1].trim());
writeFileSync(
  join(contentDir, "changelog.mdx"),
  [
    "---",
    'title: "Changelog"',
    'description: "The CHANGELOG.md file, rendered as a page: every milestone the git history closed, newest first, with no second copy of the text."',
    "---",
    "",
    "{/* Generated by scripts/generate-reference.mjs from CHANGELOG.md. Do not edit. */}",
    "",
    mdxSafe(body),
    "",
  ].join("\n"),
);
console.log("generate-reference: changelog with " + milestones.length + " milestones");

// ---------------------------------------------------------------------------
// Packages
// ---------------------------------------------------------------------------

// The core reference page is a map of the workspace, not a hand-kept table: the
// packages, their entry points, their size and what they depend on are read from
// the manifests and the sources here. Grouping is the one editorial decision, so
// it is a table (like TOKEN_FAMILIES above), not a rule guessed from names.
const PACKAGE_GROUPS = [
  {
    id: "kernel",
    title: "Kernel",
    text: "The definition, rendering and platform runtime every other package builds on.",
    packages: ["@ui-kit/core"],
  },
  {
    id: "domains",
    title: "Domains",
    text: "The behaviour domains the kernel imports for geometry and time: motion, drag and drop, virtualisation, dates.",
    packages: ["@ui-kit/motion", "@ui-kit/dnd", "@ui-kit/virtual", "@ui-kit/date", "@ui-kit/date-fns"],
  },
  {
    id: "adapters",
    title: "Adapters",
    text: "The host layers: a component definition becomes a React, Vue, Solid or Svelte component, or a custom element.",
    packages: ["@ui-kit/react", "@ui-kit/web", "@ui-kit/vue", "@ui-kit/solid", "@ui-kit/svelte"],
  },
  {
    id: "tooling",
    title: "Tooling",
    text: "The packages a host, the styles or the tests use, none of which the kernel imports.",
    packages: ["@ui-kit/testing", "@ui-kit/shortcuts", "@ui-kit/icons", "@ui-kit/styles"],
  },
  {
    id: "apps",
    title: "Apps and fixtures",
    text: "The surfaces in this repository that consume the packages: the docs site, the older Vite docs app, the playground and the example registry.",
    packages: ["@ui-kit/examples", "@ui-kit/playground", "@ui-kit/docs", "@ui-kit/docs-tanstack"],
  },
];

/** What each package does, in one sentence: the page's "role" column. */
const PACKAGE_ROLES = {
  "@ui-kit/core": "Signals, machines, the description renderer, the platform layer, the engines and every component.",
  "@ui-kit/motion": "Time as an input: schedulers, easings, closed-form springs, presence, orchestration and FLIP layout.",
  "@ui-kit/dnd": "Pure geometry, collision and sort maths, pointer and keyboard sensors, the drag session, gestures, modifiers and multi-container moves.",
  "@ui-kit/virtual": "Range math, a prefix-sum size index, anchoring, bidirectional windows, column windowing and a DOM binding.",
  "@ui-kit/date": "Integer civil dates, arithmetic, month grids, inclusive ranges, Intl formatting, locale field order and time zones.",
  "@ui-kit/date-fns": "The date-fns adapter for the same civil-date contract.",
  "@ui-kit/react": "The React adapter: one wrapper per component, the server pass, children conversion and the primitive (part takeover) layer.",
  "@ui-kit/web": "The custom-element adapter: attributes and properties in, a component instance out.",
  "@ui-kit/vue": "The Vue adapter, generated from the same definitions.",
  "@ui-kit/solid": "The Solid adapter, generated from the same definitions.",
  "@ui-kit/svelte": "The Svelte adapter, generated from the same definitions.",
  "@ui-kit/testing": "The test toolkit: mount, ARIA checks, APG pattern runs, server and direction checks, markup parsing.",
  "@ui-kit/shortcuts": "One key listener with named scopes, layer awareness, platform chords and aria-keyshortcuts.",
  "@ui-kit/icons": "Iconography as render descriptions, with no framework and no dependency.",
  "@ui-kit/styles": "Design tokens and the attribute-keyed base layer for every component.",
  "@ui-kit/examples": "The runnable registry both docs apps and the playground render.",
  "@ui-kit/playground": "The fixture harness: one tile per component and variant.",
  "@ui-kit/docs": "The first docs surface (Vite).",
  "@ui-kit/docs-tanstack": "This site: TanStack Start and fumadocs, generated from the registry and the schemas.",
};

const GROUPS_OF = Object.fromEntries(
  PACKAGE_GROUPS.flatMap((group) => group.packages.map((name) => [name, group.id])),
);

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".svelte", ".vue", ".css", ".mjs"]);

/** Every source file under a package's src (or a directory), recursively. */
function sourceFiles(dir) {
  if (!existsSync(dir)) {
    return [];
  }
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "generated" || entry.name.startsWith(".")) {
      continue;
    }
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(absolute));
      continue;
    }
    const dot = entry.name.lastIndexOf(".");
    const extension = dot === -1 ? "" : entry.name.slice(dot);
    if (SOURCE_EXTENSIONS.has(extension)) {
      found.push(absolute);
    }
  }
  return found;
}

/** Lines of source in a directory; a file's last newline is not a line. */
function countLines(files) {
  let total = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    total += text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  }
  return total;
}

/** The workspace directories that hold a package.json, from pnpm-workspace.yaml. */
const WORKSPACE_DIRS = [
  ...readdirSync(join(repoDir, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(repoDir, "packages", entry.name)),
  ...readdirSync(join(repoDir, "apps"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(repoDir, "apps", entry.name)),
  join(repoDir, "examples"),
];

const packages = [];
for (const dir of WORKSPACE_DIRS) {
  const manifestPath = join(dir, "package.json");
  if (!existsSync(manifestPath)) {
    continue;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const name = manifest.name;
  const group = GROUPS_OF[name];
  if (group === undefined) {
    continue;
  }
  const files = sourceFiles(join(dir, "src"));
  const entryPoints = Object.keys(manifest.exports ?? {});
  const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })
    .filter((dependency) => dependency.startsWith("@ui-kit/"))
    .map((dependency) => dependency);
  packages.push({
    name,
    group,
    role: PACKAGE_ROLES[name],
    path: directoryOf(dir),
    description: manifest.description ?? null,
    entryPoints: entryPoints.length === 0 ? 0 : entryPoints.length - (entryPoints.includes(".") ? 1 : 0),
    // The root entry is not a subpath; the page says "N subpaths" for the rest.
    modules: files.length,
    lines: countLines(files),
    dependsOn: dependencies,
  });
}

/** A workspace directory as the repo-relative path a reader can open. */
function directoryOf(dir) {
  return dir.slice(repoDir.length + 1);
}

packages.sort((a, b) => {
  const groupDelta =
    PACKAGE_GROUPS.findIndex((entry) => entry.id === a.group) -
    PACKAGE_GROUPS.findIndex((entry) => entry.id === b.group);
  return groupDelta !== 0 ? groupDelta : a.name.localeCompare(b.name);
});

writeFileSync(
  join(generatedDir, "packages.json"),
  JSON.stringify(
    {
      source: "pnpm-workspace.yaml, every workspace package.json and its src",
      groups: PACKAGE_GROUPS.map(({ packages: members, ...group }) => ({
        ...group,
        packages: members,
      })),
      packages,
    },
    null,
    2,
  ) + "\n",
);
console.log("generate-reference: " + packages.length + " workspace packages in " + PACKAGE_GROUPS.length + " groups");
