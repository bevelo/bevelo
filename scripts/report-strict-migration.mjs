#!/usr/bin/env node
// The strict migration, measured as a ratchet instead of retold in prose.
//
// "Headless" and "DOM-free" are different states here:
//
// - strict-dom-free: no DOM element type, DOM event type, DOM global, platform
//   import, or legacy renderer import appears in the module;
// - event-coupled: the module is headless but still interprets platform event
//   types, so input normalization has not fully moved to an adapter;
// - element/platform-coupled: the module still names elements, reads layout,
//   touches a DOM global, imports platform DOM behavior, or reaches the legacy
//   renderer.
//
// The allowlist is the ratchet. New coupling fails the check, and paying debt
// down also fails it until the smaller allowlist is written. That is deliberate:
// the file is a migration ledger, not a permanent permission slip.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const packagesDir = join(root, "packages");
const docsPath = join(root, "docs", "strict-migration-matrix.md");
const allowlistPath = join(root, "scripts", "strict-migration-allowlist.json");
const write = process.argv.includes("--write");
const check = process.argv.includes("--check") || !write;

const ELEMENT_SIGNALS = [
  "document",
  "window",
  "navigator",
  "getComputedStyle",
  "getBoundingClientRect",
  "requestAnimationFrame",
  "matchMedia",
  "ResizeObserver",
  "IntersectionObserver",
  "HTMLElement",
  "SVGElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "Element",
  "Node",
  "EventTarget",
  "localStorage",
  "sessionStorage",
];

const EVENT_SIGNALS = [
  "Event",
  "KeyboardEvent",
  "PointerEvent",
  "MouseEvent",
  "WheelEvent",
  "ClipboardEvent",
  "FocusEvent",
  "InputEvent",
  "TouchEvent",
  "DragEvent",
];

function filesIn(dir, predicate = () => true) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(full, predicate));
    else if (predicate(full)) found.push(full);
  }
  return found;
}


function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

function stripNoise(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

function wordHits(source, words) {
  return words.filter((word) => new RegExp("\\b" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(source));
}

function importsOf(source) {
  return [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
}

function camelCase(stem) {
  return stem.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

const puritySource = readFileSync(join(root, "scripts", "check-purity.mjs"), "utf8");
const strictGateFiles = new Set(
  [...puritySource.matchAll(/core\/src\/primitives\/([a-z0-9-]+\.ts)/g)].map((match) => match[1]),
);

const reactSources = filesIn(join(packagesDir, "react", "src"), (file) => file.endsWith(".tsx") || file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const solidSources = filesIn(join(packagesDir, "solid", "src"), (file) => file.endsWith(".tsx") || file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const vueSources = filesIn(join(packagesDir, "vue", "src"), (file) => file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const svelteSources = filesIn(join(packagesDir, "svelte", "src"), (file) => file.endsWith(".svelte") || file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const webSources = filesIn(join(packagesDir, "web", "src"), (file) => file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

function scanPrimitive(file) {
  const source = readFileSync(file, "utf8");
  const stripped = stripNoise(source);
  const elementHits = wordHits(stripped, ELEMENT_SIGNALS);
  const eventHits = wordHits(stripped, EVENT_SIGNALS);
  const imports = importsOf(source);
  const platformImports = imports.filter((specifier) =>
    specifier === "../platform" || specifier === "./platform" || specifier.startsWith("@ui-kit/dom"),
  );
  const legacyImports = imports.filter((specifier) =>
    specifier === "../component" || specifier === "./component" || specifier === "../render" || specifier === "./render",
  );
  const factory = stripped.includes("definePrimitive") && stripped.includes("export const");
  const stem = relative(join(packagesDir, "core", "src", "primitives"), file);
  const base = stem.replace(/\.ts$/, "");
  const factoryName = camelCase(base) + "Primitive";
  const elementCoupled = elementHits.length > 0 || platformImports.length > 0 || legacyImports.length > 0;
  const eventCoupled = !elementCoupled && eventHits.length > 0;
  const state = elementCoupled ? "element/platform-coupled" : eventCoupled ? "event-coupled" : "strict-dom-free";
  return {
    file: stem,
    base,
    role: factory ? "factory" : "support",
    state,
    strictGate: strictGateFiles.has(stem),
    react: reactSources.includes(factoryName),
    solid: solidSources.includes(factoryName),
    vueDirect: vueSources.includes("@ui-kit/core/primitives/" + base + "\""),
    svelteDirect: svelteSources.includes("@ui-kit/core/primitives/" + base + "\""),
    webDirect: webSources.includes("@ui-kit/core/primitives/" + base + "\""),
    signals: [...new Set([...elementHits, ...eventHits, ...platformImports, ...legacyImports])].sort(),
  };
}

const primitiveDir = join(packagesDir, "core", "src", "primitives");
const primitives = filesIn(primitiveDir, (file) => file.endsWith(".ts")).map(scanPrimitive);
const factories = primitives.filter((row) => row.role === "factory");
const support = primitives.filter((row) => row.role === "support");
const nonStrict = primitives.filter((row) => row.state !== "strict-dom-free");
const eventCoupled = nonStrict.filter((row) => row.state === "event-coupled").map((row) => row.file);
const elementCoupled = nonStrict.filter((row) => row.state === "element/platform-coupled").map((row) => row.file);

const componentFiles = filesIn(join(packagesDir, "core", "src", "components"), (file) => file.endsWith(".ts"));
const legacyComponents = componentFiles.filter((file) => readFileSync(file, "utf8").includes("defineComponent"));
const primitiveSymbols = new Set();
for (const file of filesIn(primitiveDir, (candidate) => candidate.endsWith(".ts"))) {
  const source = stripNoise(readFileSync(file, "utf8"));
  for (const match of source.matchAll(/export\s+const\s+([a-zA-Z0-9]+Primitive)\b/g)) {
    primitiveSymbols.add(match[1]);
  }
}
const legacyWithoutPrimitive = legacyComponents
  .map((file) => relative(join(packagesDir, "core", "src", "components"), file).replace(/\.ts$/, ""))
  .filter((name) => !primitiveSymbols.has(camelCase(name) + "Primitive"));

function countFiles(dir, extension, needle) {
  return filesIn(dir, (file) => file.endsWith(extension)).filter((file) => readFileSync(file, "utf8").includes(needle)).length;
}

const adapterRows = [
  {
    adapter: "React",
    headless: countFiles(join(packagesDir, "react", "src"), ".tsx", "usePrimitive("),
    legacyElement: filesIn(join(packagesDir, "react", "src"), (file) => file.endsWith(".tsx") || file.endsWith(".ts"))
      .filter((file) => /instance\??\.element/.test(stripComments(readFileSync(file, "utf8")))).length,
    note: "broad production primitive path; composition escape hatch still has a legacy instance-based module",
  },
  {
    adapter: "Solid",
    headless: countFiles(join(packagesDir, "solid", "src"), ".tsx", "usePrimitive("),
    legacyElement: filesIn(join(packagesDir, "solid", "src"), (file) => file.endsWith(".tsx") || file.endsWith(".ts"))
      .filter((file) => /instance\??\.element/.test(stripComments(readFileSync(file, "utf8")))).length,
    note: "broad production primitive path",
  },
  {
    adapter: "Vue",
    headless: countFiles(join(packagesDir, "vue", "src"), ".ts", "usePrimitive("),
    legacyElement: countFiles(join(packagesDir, "vue", "src"), ".ts", "createVueComponent("),
    note: "all components on the headless primitive path; legacy seam files remain only as seam infrastructure",
  },
  {
    adapter: "Svelte",
    headless: filesIn(join(packagesDir, "svelte", "src"), (file) => file.endsWith(".svelte"))
      .filter((file) => readFileSync(file, "utf8").includes("usePrimitive(")).length,
    legacyElement: filesIn(join(packagesDir, "svelte", "src"), (file) => file.endsWith(".svelte"))
      .filter((file) => readFileSync(file, "utf8").includes('from "./adapter.svelte"')).length,
    note: "all components on the headless primitive path; legacy seam files remain only as seam infrastructure",
  },
  {
    adapter: "Web Components",
    headless: countFiles(join(packagesDir, "web", "src", "elements"), ".ts", "defineStrictElement("),
    legacyElement: countFiles(join(packagesDir, "web", "src", "elements"), ".ts", "defineElement("),
    note: "all generated elements on the strict defineStrictElement path; compositions render into light DOM with keyed patching",
  },
];

function count(rows, state) {
  return rows.filter((row) => row.state === state).length;
}

function yesNo(value) {
  return value ? "yes" : "—";
}

function markdown() {
  const lines = [];
  lines.push("# Strict migration matrix");
  lines.push("");
  lines.push("<!-- Generated by scripts/report-strict-migration.mjs. Edit the script, not this table. -->");
  lines.push("");
  lines.push("This is the executable inventory for the strict DOM-free migration. It deliberately");
  lines.push("separates three states that are easy to conflate:");
  lines.push("");
  lines.push("- **strict-dom-free**: no DOM element type, DOM event type, DOM global, platform import, or legacy renderer import in the module;");
  lines.push("- **event-coupled**: headless, but still interpreting platform event types inside core;");
  lines.push("- **element/platform-coupled**: still naming elements, reading layout, touching DOM globals, importing platform behavior, or reaching the legacy renderer.");
  lines.push("");
  lines.push("The ratchet is `scripts/strict-migration-allowlist.json`. New coupling fails the");
  lines.push("check; paying debt down also fails it until the smaller allowlist is generated with");
  lines.push("`pnpm migration:matrix`.");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| scope | total | strict-dom-free | event-coupled | element/platform-coupled |");
  lines.push("|---|---:|---:|---:|---:|");
  lines.push(`| all primitive modules | ${primitives.length} | ${count(primitives, "strict-dom-free")} | ${count(primitives, "event-coupled")} | ${count(primitives, "element/platform-coupled")} |`);
  lines.push(`| primitive factories | ${factories.length} | ${count(factories, "strict-dom-free")} | ${count(factories, "event-coupled")} | ${count(factories, "element/platform-coupled")} |`);
  lines.push(`| primitive support modules | ${support.length} | ${count(support, "strict-dom-free")} | ${count(support, "event-coupled")} | ${count(support, "element/platform-coupled")} |`);
  lines.push("");
  lines.push(`Legacy component layer: **${legacyComponents.length}** component files still use \`defineComponent\`; **${legacyWithoutPrimitive.length}** of them do not yet have a primitive factory export.`);
  lines.push("");
  lines.push("## Adapter state");
  lines.push("");
  lines.push("| adapter | primitive/headless files | legacy-instance files | note |");
  lines.push("|---|---:|---:|---|");
  for (const row of adapterRows) {
    lines.push(`| ${row.adapter} | ${row.headless} | ${row.legacyElement} | ${row.note} |`);
  }
  lines.push("");
  lines.push("## Primitive modules");
  lines.push("");
  lines.push("| module | role | state | purity gate | React use | Solid use | direct Vue/Svelte/Web strict use | remaining signals |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const row of primitives) {
    const direct = [row.vueDirect ? "vue" : undefined, row.svelteDirect ? "svelte" : undefined, row.webDirect ? "web" : undefined].filter(Boolean).join(", ") || "—";
    const signals = row.signals.length === 0 ? "—" : row.signals.map((signal) => "`" + signal + "`").join(", ");
    lines.push(`| \`${row.file}\` | ${row.role} | ${row.state} | ${yesNo(row.strictGate)} | ${yesNo(row.react)} | ${yesNo(row.solid)} | ${direct} | ${signals} |`);
  }
  lines.push("");
  lines.push("## Legacy components without a same-named primitive factory");
  lines.push("");
  if (legacyWithoutPrimitive.length === 0) {
    lines.push("None by factory export name. This does not mean migration is complete; it only means a primitive export exists.");
  } else {
    for (const name of legacyWithoutPrimitive) lines.push(`- \`${name}\``);
  }
  lines.push("");
  lines.push("## What this matrix does not claim");
  lines.push("");
  lines.push("- A green repository gate does not mean strict migration is complete.");
  lines.push("- `React use` or `Solid use` means the primitive is referenced by that adapter, not that the primitive itself is strict.");
  lines.push("- `strict-dom-free` is a static boundary classification. Behavioural parity still needs the component's tests and browser gates.");
  lines.push("");
  return lines.join("\n");
}

function allowlistJson() {
  return JSON.stringify({
    eventCoupled,
    elementCoupled,
  }, null, 2) + "\n";
}

const nextDocs = markdown();
const nextAllowlist = allowlistJson();
const currentDocs = readIfExists(docsPath);
const currentAllowlist = readIfExists(allowlistPath);

if (write) {
  writeFileSync(docsPath, nextDocs, "utf8");
  writeFileSync(allowlistPath, nextAllowlist, "utf8");
}

const stale = [];
if (currentDocs !== nextDocs) stale.push(relative(root, docsPath));
if (currentAllowlist !== nextAllowlist) stale.push(relative(root, allowlistPath));

console.log(
  "strict migration: " +
    `${count(primitives, "strict-dom-free")}/${primitives.length} primitive modules strict; ` +
    `${count(primitives, "event-coupled")} event-coupled; ` +
    `${count(primitives, "element/platform-coupled")} element/platform-coupled; ` +
    `${legacyComponents.length} legacy defineComponent files`,
);

if (check && stale.length > 0) {
  console.error("strict migration ledger is stale:");
  for (const file of stale) console.error("  - " + file);
  console.error("run `pnpm migration:matrix` after adding coupling or paying it down");
  process.exit(1);
}
