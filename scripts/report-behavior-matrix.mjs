#!/usr/bin/env node
// The cross-adapter behavior coverage matrix.
//
// Every adapter ships the same component inventory, but each adapter's tests
// grew independently. A component with no behavioral tests in an adapter is a
// production blind spot: the svelte adapter went to production with every
// slot binding dead, and nothing noticed because the components with the
// deadest runtimes (slider, sortable) had no svelte tests at all.
//
// This report maps each adapter's component inventory against its test files
// and writes docs/behavior-matrix.md. Coverage is filename evidence — a test
// file named after the component exists — which is a floor, not a proof of
// depth. Run with --check to fail when a component covered elsewhere loses
// its coverage (the ratchet direction), with the ledger in
// scripts/behavior-matrix-allowlist.json listing the gaps being paid down.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const write = process.argv.includes("--write");
const check = process.argv.includes("--check") || !write;
const allowlistPath = join(root, "scripts", "behavior-matrix-allowlist.json");

const ADAPTERS = {
  react: { src: "packages/react/src", srcExt: ".tsx", testDir: "packages/react/test" },
  solid: { src: "packages/solid/src", srcExt: ".tsx", testDir: "packages/solid/test" },
  vue: { src: "packages/vue/src", srcExt: ".ts", testDir: "packages/vue/test" },
  svelte: { src: "packages/svelte/src", srcExt: ".svelte", testDir: "packages/svelte/test" },
  web: { src: "packages/web/src/elements", srcExt: ".ts", testDir: "packages/web/test" },
};

// Non-component files inside src directories.
const SKIP_SRC = new Set([
  "headless", "portal", "portal-context", "describe", "describe.svelte", "description-content",
  "hidden-input", "index", "layer", "parts-part", "parts-root", "primitive", "strict",
  "roving-focus", "presence", "types", "utils", "compose-refs",
]);

function componentsOf(adapter) {
  const spec = ADAPTERS[adapter];
  let files;
  try {
    files = readdirSync(join(root, spec.src));
  } catch {
    return [];
  }
  const names = new Set();
  for (const file of files) {
    if (!file.endsWith(spec.srcExt)) continue;
    const base = file.slice(0, -spec.srcExt.length);
    if (base.endsWith("-strict") || base.endsWith(".svelte")) continue;
    if (SKIP_SRC.has(base)) continue;
    names.add(base);
  }
  return [...names].sort();
}

function testFilesOf(adapter) {
  const spec = ADAPTERS[adapter];
  let files;
  try {
    files = readdirSync(join(root, spec.testDir));
  } catch {
    return [];
  }
  return files.filter((file) => file.endsWith(".test.ts") || file.endsWith(".test.tsx"));
}

/** A test file covers a component when its content references the component's
 * source — an import path, a mount string, or the component's file name. Content
 * evidence, not filename evidence: web's elements-coverage suites name nothing
 * but exercise everything. Parts variants (`x-parts`) are covered when the base
 * component is. */
function covered(component, testFiles, testDir) {
  const base = component.replace(/-parts$/, "");
  return testFiles.some((file) => {
    const name = file.replace(/\.test\.tsx?$/, "");
    if (name === base || name.startsWith(base + "-")) return true;
    try {
      const content = readFileSync(join(testDir, file), "utf8");
      // references like src/accordion, src/accordion.svelte, ./accordion, or the
      // component tag in a mount/template string
      const terminator = "(-parts)?(\\.|\\s|\"|'|`|/)";
      return new RegExp("(src/|\\./|elements/)" + base + terminator).test(content)
        || new RegExp("\\b" + base + "\\.(svelte|tsx|ts)").test(content);
    } catch {
      return false;
    }
  });
}

const inventories = {};
const tests = {};
for (const adapter of Object.keys(ADAPTERS)) {
  inventories[adapter] = componentsOf(adapter);
  tests[adapter] = testFilesOf(adapter);
}

// The union inventory: components present in at least two adapters.
const allComponents = new Set();
for (const adapter of Object.keys(inventories)) {
  for (const component of inventories[adapter]) allComponents.add(component);
}

const rows = [];
for (const component of [...allComponents].sort()) {
  const present = {};
  const coveredIn = {};
  for (const adapter of Object.keys(ADAPTERS)) {
    present[adapter] = inventories[adapter].includes(component);
    coveredIn[adapter] = present[adapter] && covered(component, tests[adapter], join(root, ADAPTERS[adapter].testDir));
  }
  rows.push({ component, present, coveredIn });
}

// Matrix markdown.
const adapters = Object.keys(ADAPTERS);
const header = "| component |" + adapters.map((a) => " " + a + " |").join("");
const divider = "|" + "---|".repeat(adapters.length + 1);
const lines = [
  "# Cross-adapter behavior coverage",
  "",
  "Generated by `scripts/report-behavior-matrix.mjs`. A cell marks the component's",
  "presence in the adapter and whether any test file names it:",
  "",
  "- `x` — tested",
  "- `o` — present, no test file names it",
  "- ` ` — the adapter does not ship the component",
  "",
  header,
  divider,
];
let gaps = 0;
let cells = 0;
for (const row of rows) {
  const cellsOut = adapters.map((adapter) => {
    if (!row.present[adapter]) return "  ";
    cells++;
    if (row.coveredIn[adapter]) return " x ";
    gaps++;
    return " o ";
  });
  lines.push("| " + row.component + " |" + cellsOut.map((c) => c + "|").join(""));
}
lines.push("");
lines.push("Coverage: " + (cells - gaps) + "/" + cells + " component-adapter cells have test evidence; " + gaps + " gaps.");
lines.push("");
const markdown = lines.join("\n");

if (write || !check) {
  writeFileSync(join(root, "docs", "behavior-matrix.md"), markdown);
}

// The gap ledger for --check mode: component:adapter pairs excused while paying down.
let allowlist = { gaps: [] };
if (existsSync(allowlistPath)) {
  allowlist = JSON.parse(readFileSync(allowlistPath, "utf8"));
}
const currentGaps = [];
for (const row of rows) {
  for (const adapter of adapters) {
    if (row.present[adapter] && !row.coveredIn[adapter]) {
      currentGaps.push(row.component + ":" + adapter);
    }
  }
}

if (write) {
  writeFileSync(allowlistPath, JSON.stringify({ gaps: currentGaps.sort() }, null, 2) + "\n");
  console.log("behavior matrix: written, " + gaps + " gaps ledgered");
  process.exit(0);
}

const excused = new Set(allowlist.gaps);
const newGaps = currentGaps.filter((gap) => !excused.has(gap));
const paidDown = allowlist.gaps.filter((gap) => !currentGaps.includes(gap));
if (paidDown.length > 0) {
  console.error("behavior matrix: gaps paid down — rerun with --write to shrink the ledger:");
  for (const gap of paidDown) console.error("  " + gap);
}
if (newGaps.length > 0) {
  console.error("behavior matrix: " + newGaps.length + " new coverage gap(s)");
  for (const gap of newGaps) console.error("  " + gap);
  process.exit(1);
}
if (paidDown.length > 0) process.exit(1);
console.log("behavior matrix: " + (cells - gaps) + "/" + cells + " covered, " + gaps + " ledgered gaps, no new gaps");
