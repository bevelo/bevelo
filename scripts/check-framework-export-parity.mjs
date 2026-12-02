#!/usr/bin/env node
// React and Solid are the reference adapter surfaces. Every component both
// expose as a subpath must exist in Vue, Svelte and the custom elements of
// @bevelo/web, and be reachable there: through the package subpath and through
// the root entry (for web, the elements aggregate the root re-exports).

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const allowlist = JSON.parse(
  readFileSync(join(root, "scripts", "framework-parity-allowlist.json"), "utf8"),
);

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

/**
 * Where each checked adapter keeps a component: the first existing file, the
 * package subpath that reaches it, and the module the root entry re-exports it
 * through.
 */
const ADAPTERS = [
  {
    packageName: "vue",
    locations: (name) => [{ file: componentFile("vue", name, ".ts"), subpath: name, entry: "index.ts" }],
  },
  {
    packageName: "svelte",
    locations: (name) => [
      { file: componentFile("svelte", name, ".svelte"), subpath: name, entry: "index.ts" },
      { file: componentFile("svelte", name, ".ts"), subpath: name, entry: "index.ts" },
    ],
  },
  {
    packageName: "web",
    locations: (name) => [
      { file: componentFile("web", "elements/" + name, ".ts"), subpath: "elements/" + name, entry: "elements.ts" },
      { file: componentFile("web", name, ".ts"), subpath: name, entry: "index.ts" },
    ],
  },
];

/** Whether an entry module names `./<subpath>` as a whole path, not as a prefix of a longer one. */
function reExports(source, subpath) {
  const escaped = subpath.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  return new RegExp("\\./" + escaped + "(?![\\w-])").test(source);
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
const allowlistedGaps = [];
for (const { packageName, locations } of ADAPTERS) {
  const exports = manifestExports(packageName);
  const allowedMissing = new Set(allowlist[packageName] ?? []);
  for (const name of allowedMissing) {
    if (!reference.includes(name)) {
      problems.push(`${packageName}: ${name} is in framework-parity-allowlist.json but not in reference surface; remove it`);
    }
  }
  for (const name of reference) {
    const found = locations(name).find((location) => existsSync(location.file));
    if (found === undefined) {
      if (allowedMissing.has(name)) {
        allowlistedGaps.push(`${packageName}/${name}`);
      } else {
        problems.push(`${packageName}: missing ${name} (present in React + Solid; implement it or explicitly allowlist in scripts/framework-parity-allowlist.json)`);
      }
      continue;
    }
    if (allowedMissing.has(name)) {
      problems.push(`${packageName}: ${name} now exists; remove it from scripts/framework-parity-allowlist.json`);
    }
    if (!exports.has(found.subpath)) {
      problems.push(`${packageName}: ${name} has an implementation but no ./${found.subpath} package export`);
    }
    const entry = readFileSync(join(root, "packages", packageName, "src", found.entry), "utf8");
    if (!reExports(entry, found.subpath)) {
      problems.push(`${packageName}: ${name} has an implementation but no root entry export`);
    }
  }
}

if (problems.length > 0) {
  console.error("framework export parity:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}

console.log(
  `framework export parity: ${reference.length} reference component surfaces checked (${allowlistedGaps.length} allowlisted missing across vue/svelte/web)`,
);
