#!/usr/bin/env node
// Keeps the element distribution's entry points in step with src/elements:
// src/elements.ts re-exports every element module, and package.json carries one
// `./elements/<name>` subpath per module in both `exports` and
// `publishConfig.exports`.
//
// Run: node scripts/sync-elements.mjs [--check]
//   --check  compare instead of write; exits 1 when an entry point is stale.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const elementsDir = path.join(packageDir, "src", "elements");
const names = fs
  .readdirSync(elementsDir)
  .filter((file) => file.endsWith(".ts"))
  .map((file) => file.slice(0, -3))
  .sort();

const aggregate =
  "// Every element in the distribution. Importing this module defines all of\n" +
  "// them; a host that wants one imports its own subpath and pays for that one.\n" +
  "//\n" +
  "// Written by scripts/sync-elements.mjs from the files in src/elements.\n" +
  "//\n" +
  "// @experimental — the distribution's shape may change in any minor release.\n\n" +
  names.map((name) => `export * from "./elements/${name}";\n`).join("");

function withElementSubpaths(exports, entryFor) {
  const next = {};
  let placed = false;
  for (const [key, value] of Object.entries(exports)) {
    if (key.startsWith("./elements/")) {
      if (!placed) {
        for (const name of names) next[`./elements/${name}`] = entryFor(name);
        placed = true;
      }
      continue;
    }
    next[key] = value;
  }
  if (!placed) for (const name of names) next[`./elements/${name}`] = entryFor(name);
  return next;
}

const manifestPath = path.join(packageDir, "package.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.exports = withElementSubpaths(manifest.exports, (name) => `./src/elements/${name}.ts`);
manifest.publishConfig.exports = withElementSubpaths(manifest.publishConfig.exports, (name) => ({
  types: `./dist/elements/${name}.d.ts`,
  import: `./dist/elements/${name}.js`,
}));

const outputs = new Map([
  [path.join(packageDir, "src", "elements.ts"), aggregate],
  [manifestPath, JSON.stringify(manifest, null, 2) + "\n"],
]);

const check = process.argv.includes("--check");
let stale = 0;
for (const [file, content] of outputs) {
  if (fs.readFileSync(file, "utf8") === content) continue;
  if (check) {
    stale += 1;
    console.error("stale: " + path.relative(packageDir, file));
    continue;
  }
  fs.writeFileSync(file, content);
}
if (stale > 0) {
  console.error("Run: node packages/web/scripts/sync-elements.mjs");
  process.exit(1);
}
console.log(`${check ? "checked" : "synced"} ${names.length} element modules`);
