#!/usr/bin/env node
/**
 * Generates (or checks) apps/docs/public/llms.txt — the map an agent reads
 * before it touches the kit.
 *
 * The component list is not written by hand. This script imports the same
 * registry the docs site renders (@ui-kit/examples) and emits one entry per
 * component, so a new component appears here by being written, not by being
 * remembered, and `--check` fails when the committed file is stale.
 *
 * The registry is TypeScript that renders JSX, which plain Node cannot import.
 * `vite-plus/register` installs the transform pipeline the apps are built with,
 * so no build step and no generated intermediate file is involved. The package
 * list is the one part that is authored: a package needs a sentence saying what
 * it is for, and that is a decision, not a fact to extract.
 *
 * Usage:
 *   node apps/docs/scripts/check-llms.mjs           # write apps/docs/public/llms.txt
 *   node apps/docs/scripts/check-llms.mjs --check   # fail if the committed file is stale
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..", "..");
const outputFile = join(appRoot, "public", "llms.txt");

/**
 * One line per package, in the order a reader meets them: the kernel, the two
 * adapters, the domains, then the packages a host opts into. Only packages that
 * exist are listed, so a package whose folder is not in the workspace yet is
 * written here once and appears the moment it lands.
 */
const PACKAGES = [
  ["@ui-kit/core", "the kernel (signals, machines, description renderer, string renderer, agent surface), the platform layer, the engines, and every component"],
  ["@ui-kit/react", "the React adapter: places a component's element and forwards props"],
  ["@ui-kit/web", "the custom element adapter: one element per component, attributes to props"],
  ["@ui-kit/motion", "clock, easings, closed-form springs, keyframes, presence, FLIP and orchestration"],
  ["@ui-kit/dnd", "drag session machine, pointer and keyboard sensors, collision, sortable maths, modifiers"],
  ["@ui-kit/virtual", "range maths, variable-size index, scroll anchoring, header and column windowing"],
  ["@ui-kit/date", "integer civil dates, calendars, ranges, Intl formatting, IANA zone arithmetic"],
  ["@ui-kit/date-fns", "the token format/parse engine behind the @ui-kit/date contract"],
  ["@ui-kit/styles", "design tokens, the base layer for every component's attributes, and the theme entry point"],
  ["@ui-kit/shortcuts", "one key listener, named scopes, layer awareness, platform modifier mapping, aria-keyshortcuts"],
  ["@ui-kit/testing", "mount with input drivers, checkAria, checkPattern (APG sequences, aria-activedescendant), checkDirection (RTL arrows), checkServer (a render with no DOM) and renderMarkup"],
  ["@ui-kit/examples", "runnable examples and the registry this file and the docs site are generated from"],
];

/** The kit in one paragraph; the same claim the README makes, no more. */
const ABOUT = [
  "A TypeScript component kit with its own kernel: a signal graph, a state machine runtime,",
  "a description renderer, and a platform layer that owns layers, dismissal, focus and inertness.",
  "Components own their DOM and put their state in ARIA and data attributes; the attaching layer",
  "supplies the same behaviour to markup a host already wrote.",
  "Packages: motion, drag and drop, virtualisation, dates, keyboard shortcuts, testing and styles.",
];

/** The agent surface, in order. */
const AGENT = [
  "`snapshot(scope?)` (from `@ui-kit/core`) describes what is on screen: role, name, ARIA state, a field's value, focus, and `outline` when text is easier than a tree. A node from a kit component carries `component` and the api `actions` it offers.",
  "`query({ text, kind, within, limit })` finds nodes by words without listing the page. It never opens anything.",
  "`act(step)` or `act([steps])` does the one thing a user would do next: `click`, `focus`, `press` (a key) and `type` (text into a field), each named by `ref` or by `target` (the words on it). `invoke` calls one of the api methods the node lists, with `args`, when a gesture cannot express it in one step. A batch stops at the first refusal. It dispatches the events the components already handle, then settles the render.",
  "Every action returns `changes`: value, checked, selected, expanded, pressed, disabled, focus, added, removed — so a caller does not need another snapshot to know what happened.",
  "A component that left the page is still described with `offPage: true` and the state it had, as memory rather than a handle: acting on it answers `off-page`.",
  "Failures are answers, not silence: `{ ok: false, reason }` with `unknown-ref`, `unknown-target`, `off-page`, `no-component`, `unknown-action`, `action-failed`, `disabled`, `not-a-field`, `read-only`, `nothing-focused`, `confirmation-required`.",
  "Policy lives on the markup: `data-agent-confirm` makes a step need `confirmed: true`, `data-agent-secret` redacts a value, `data-agent-ignore` hides a subtree. Hidden, `inert` and `aria-hidden` subtrees are never described, a password is never described, and a removed node's ref stops resolving.",
  "`agentTools` is the same three calls as JSON Schema, for a model API that takes tool definitions.",
];

/** What server rendering does and does not promise, in order. */
const SERVER = [
  "`describe(definition, props)` gives one component's description with no DOM, and `toMarkup(description)` serialises it; both are exports of `@ui-kit/core`.",
  "`@ui-kit/react` renders that description as React elements during a server render, so `renderToString` returns the component's markup and hydration agrees with it. Host React children arrive on the client (they go through a slot, which is a portal).",
  "Pass `id` for any component that owns ids when server rendering: generated ids come from a counter, and a server and a client allocate different numbers.",
  "Only initial state is rendered: a machine is in its `initial` state, signals hold their seeds, and `mount()` has not run.",
];

/** The keyboard model in exactly three lines, because that is the whole contract. */
const KEYBOARD = [
  "Roving tabindex: one tab stop per group; arrows move focus and the tabindex together, Home/End jump to the ends, disabled items are skipped.",
  "Selection is separate from focus; aria-selected / aria-expanded / aria-checked are on every part and double as the styling hooks.",
  "Escape and outside presses are answered once, by the top layer; a modal layer makes the rest of the page inert and returns focus on close.",
];

function firstSentence(text) {
  const single = String(text).replace(/\s+/g, " ").trim();
  const match = /^(.+?[.!?])(?:\s|$)/.exec(single);
  return (match ? match[1] : single).trim();
}

async function loadRegistry() {
  // Registers the same TS/TSX transform the apps build with, so the real
  // registry can be imported here instead of parsed or duplicated.
  await import("vite-plus/register");
  const entry = join(repoRoot, "examples", "src", "index.ts");
  if (!existsSync(entry)) {
    throw new Error(`registry not found at ${entry}`);
  }
  const registry = await import(pathToFileURL(entry).href);
  if (!Array.isArray(registry.components) || registry.components.length === 0) {
    throw new Error("@ui-kit/examples did not export a non-empty components list");
  }
  return registry.components;
}

function existingPackages() {
  return PACKAGES.filter(([name]) => {
    const folder = name.replace("@ui-kit/", "");
    if (folder === "examples") {
      return existsSync(join(repoRoot, "examples", "package.json"));
    }
    return existsSync(join(repoRoot, "packages", folder, "package.json"));
  });
}

function generate(components) {
  const exampleCount = components.reduce((total, doc) => total + doc.examples.length, 0);
  const lines = [];

  lines.push("# ui-kit", "");
  lines.push("> " + ABOUT.join(" ").replace(/\s+/g, " ").trim(), "");
  lines.push(
    `${components.length} components, ${exampleCount} examples, ${existingPackages().length} workspace packages. This file is generated from the examples registry; do not edit it by hand.`,
    "",
  );

  lines.push("## Packages", "");
  for (const [name, description] of existingPackages()) {
    lines.push(`- \`${name}\` — ${description}`);
  }
  lines.push("");

  lines.push("## Components", "");
  lines.push("Each component is a subpath of @ui-kit/core, and a page at #<name> in the docs site; #<name>/api deep-links to its generated API table.", "");
  for (const doc of components) {
    const pattern = doc.spec ? ` Pattern: ${doc.spec}.` : "";
    lines.push(`- \`@ui-kit/core/${doc.name}\` — ${doc.title}: ${firstSentence(doc.description)}${pattern}`);
  }
  lines.push("");

  lines.push("## Operating it from a model", "");
  for (const line of AGENT) {
    lines.push(`- ${line}`);
  }
  lines.push("");

  lines.push("## Server rendering", "");
  for (const line of SERVER) {
    lines.push(`- ${line}`);
  }
  lines.push("");

  lines.push("## Keyboard model", "");
  for (const line of KEYBOARD) {
    lines.push(`- ${line}`);
  }
  lines.push("");

  lines.push("## Docs", "");
  lines.push("Serve the site with `pnpm docs` (http://localhost:5321); pages are hash routes.", "");
  lines.push("- `#` — overview and the component index");
  lines.push("- `#guides/getting-started` — install, and the two ways to use a component");
  lines.push("- `#guides/keyboard-and-focus` — roving tabindex, one tab stop, top-layer dismissal");
  lines.push("- `#guides/styling` — attributes as the API, @ui-kit/styles tokens, data-theme");
  lines.push("- `#guides/server-rendering` — what is promised about SSR and what the docs prerender");
  lines.push("- `#guides/accessibility` — the APG patterns, the test contract and the audit");
  lines.push("- `#guides/using-react` — typed props, event aliases, compound menus and overlays");
  lines.push("- `#guides/react-parity` — the React surface next to the reference kit, and what migrating changes");
  lines.push("- `#<component>` — live examples, keyboard table, notes and the API table");
  lines.push("- `#<component>/api` — the same page scrolled to its API section");
  lines.push("");

  const text = lines.join("\n");
  for (const doc of components) {
    if (!text.includes(doc.name)) {
      throw new Error(`llms.txt would miss component "${doc.name}"`);
    }
  }
  return text;
}

async function main() {
  const check = process.argv.includes("--check");
  const components = await loadRegistry();
  const expected = generate(components);

  if (check) {
    const actual = existsSync(outputFile) ? readFileSync(outputFile, "utf8") : "";
    if (actual !== expected) {
      const expectedLines = expected.split("\n");
      const actualLines = actual.split("\n");
      const index = expectedLines.findIndex((line, at) => line !== actualLines[at]);
      const lineNumber = index === -1 ? Math.min(expectedLines.length, actualLines.length) + 1 : index + 1;
      console.error(`llms.txt is stale (first difference at line ${lineNumber}).`);
      console.error(`  committed: ${actualLines[index] === undefined ? "(missing line)" : actualLines[index]}`);
      console.error(`  expected:  ${expectedLines[index] === undefined ? "(no line)" : expectedLines[index]}`);
      console.error("Regenerate it with: node apps/docs/scripts/check-llms.mjs");
      process.exitCode = 1;
      return;
    }
    console.log(`llms.txt is current: ${components.length} components, ${existingPackages().length} packages.`);
    return;
  }

  mkdirSync(dirname(outputFile), { recursive: true });
  writeFileSync(outputFile, expected);
  console.log(
    `wrote apps/docs/public/llms.txt: ${components.length} components, ${existingPackages().length} packages, ${expected.length} bytes`,
  );
}

await main();