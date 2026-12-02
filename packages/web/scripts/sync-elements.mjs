#!/usr/bin/env node
// Keeps the element distribution's entry points in step with src/elements:
// src/elements.ts re-exports every element module, src/index.ts names each
// module's exports in its element block, and package.json carries one
// `./elements/<name>` subpath per module in both `exports` and
// `publishConfig.exports`. It also fails when a tag or event name the package
// declares lacks the `bevelo-` prefix.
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

/** The names a module declares as exported values and types, in source order. */
function declaredExports(source) {
  const values = [];
  const types = [];
  for (const match of source.matchAll(/^export\s+(const|function|class|type|interface)\s+([A-Za-z0-9_$]+)/gm)) {
    (match[1] === "type" || match[1] === "interface" ? types : values).push(match[2]);
  }
  return { values, types };
}

const BLOCK_START = "// Element classes, one line per module in src/elements (written by scripts/sync-elements.mjs).\n";
const BLOCK_END = "// End of element classes.\n";
const rootBlock =
  BLOCK_START +
  names
    .map((name) => {
      const { values, types } = declaredExports(fs.readFileSync(path.join(elementsDir, name + ".ts"), "utf8"));
      const from = `"./elements/${name}"`;
      return (
        (values.length > 0 ? `export { ${values.join(", ")} } from ${from};\n` : "") +
        (types.length > 0 ? `export type { ${types.join(", ")} } from ${from};\n` : "")
      );
    })
    .join("") +
  BLOCK_END;

const indexPath = path.join(packageDir, "src", "index.ts");
const indexSource = fs.readFileSync(indexPath, "utf8");
const blockAt = indexSource.indexOf(BLOCK_START);
const blockEnd = indexSource.indexOf(BLOCK_END);
if (blockAt < 0 || blockEnd < blockAt) {
  console.error("src/index.ts has no element block; add the two marker lines of scripts/sync-elements.mjs");
  process.exit(1);
}
const index = indexSource.slice(0, blockAt) + rootBlock + indexSource.slice(blockEnd + BLOCK_END.length);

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
  [indexPath, index],
  [manifestPath, JSON.stringify(manifest, null, 2) + "\n"],
]);

// Every tag and CustomEvent name the package declares carries the `bevelo-` prefix.
const TAG_PREFIX = "bevelo-";
const unprefixed = [];
for (const file of [
  ...names.map((name) => path.join(elementsDir, name + ".ts")),
  path.join(packageDir, "src", "preferences.ts"),
  path.join(packageDir, "src", "sortable-board-strict.ts"),
  path.join(packageDir, "src", "virtual-list-strict.ts"),
]) {
  const source = fs.readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:\btag\s*[:=]|\bTAG\s*=|\bon[A-Z][A-Za-z]*\s*:)\s*["'`]([a-z][a-z0-9]*-[a-z0-9-]*)["'`]/g)) {
    if (!match[1].startsWith(TAG_PREFIX)) unprefixed.push(`${path.relative(packageDir, file)}: "${match[1]}"`);
  }
}
if (unprefixed.length > 0) {
  console.error(`tag or event names without the "${TAG_PREFIX}" prefix:\n  ` + unprefixed.join("\n  "));
  process.exit(1);
}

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
