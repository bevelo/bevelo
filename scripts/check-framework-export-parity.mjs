#!/usr/bin/env node
// React and Solid are the reference adapter surfaces. When both expose a
// component subpath and Vue or Svelte ships that component's implementation,
// the component must be reachable there too: through the package subpath and
// through the root entry. This check exists because Badge, Kbd, Skeleton, and
// Spinner were implemented in both adapters while remaining unreachable in one
// or both public surfaces.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const INTERNAL = new Set([
  "headless",
]);

function manifestExports(packageName) {
  const manifest = JSON.parse(readFileSync(join(root, "packages", packageName, "package.json"), "utf8"));
  return new Set(
    Object.keys(manifest.exports ?? {})
      .filter((key) => key.startsWith("./"))
      .map((key) => key.slice(2)),
  );
}

function componentFile(packageName, name, extension) {
  return join(root, "packages", packageName, "src", name + extension);
}

const reactExports = manifestExports("react");
const solidExports = manifestExports("solid");
const reference = [...reactExports]
  .filter((name) => solidExports.has(name))
  .filter((name) => !name.endsWith("-parts") && !name.endsWith("-strict") && !INTERNAL.has(name))
  .filter((name) =>
    existsSync(componentFile("react", name, ".tsx")) &&
    existsSync(componentFile("solid", name, ".tsx")))
  .sort();

const problems = [];
for (const [packageName, extension] of [["vue", ".ts"], ["svelte", ".svelte"]]) {
  const exports = manifestExports(packageName);
  const index = readFileSync(join(root, "packages", packageName, "src", "index.ts"), "utf8");
  for (const name of reference) {
    if (!existsSync(componentFile(packageName, name, extension))) continue;
    if (!exports.has(name)) {
      problems.push(`${packageName}: ${name} has an implementation but no ./${name} package export`);
    }
    if (!index.includes(`./${name}`)) {
      problems.push(`${packageName}: ${name} has an implementation but no root entry export`);
    }
  }
}

if (problems.length > 0) {
  console.error("framework export parity:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}

console.log(`framework export parity: ${reference.length} reference component surfaces reachable`);
