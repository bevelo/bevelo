#!/usr/bin/env node
// Every module a package publishes must be reachable from its root entry point.
//
// A subpath export that nobody re-exports is how a package ends up usable only by
// deep import: the root surface looks complete, and a host that imports from the
// package root silently cannot reach it. This check compares the two lists.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractExportPath, resolveSourceForExport } from "./lib/package-exports.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");

/** The exported names declared in a module, from its export statements. */
function exportedNames(text) {
  const names = new Set();
  const patterns = [
    /export\s*(?:type\s*)?\{([^}]*)\}/g,
    /^export\s+(?:declare\s+)?(?:const|function|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/gm,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (match[1].split(",").length === 1 && /^[A-Za-z0-9_$]+$/.test(match[1].trim())) {
        names.add(match[1].trim());
        continue;
      }
      for (const part of match[1].split(",")) {
        const cleaned = part.trim().replace(/^type\s+/, "");
        if (cleaned === "") continue;
        const alias = cleaned.split(/\s+as\s+/);
        names.add((alias[1] ?? alias[0]).trim());
      }
    }
  }
  return names;
}

/** A module's exported names, following `export * from "./relative"` re-exports. */
function reachableNames(file, seen = new Set()) {
  if (seen.has(file)) return new Set();
  seen.add(file);
  const text = readFileSync(file, "utf8");
  const names = exportedNames(text);
  for (const match of text.matchAll(/^export\s*\*\s*from\s*"(\.[^"]+)"/gm)) {
    const base = join(dirname(file), match[1]);
    const target = [base + ".ts", base + ".tsx", join(base, "index.ts")].find((candidate) => existsSync(candidate));
    if (target !== undefined) for (const name of reachableNames(target, seen)) names.add(name);
  }
  return names;
}

// `./switch` exports the component under its own name while the root calls it switchControl
// because `switch` is reserved.
const RENAMED_SUBPATHS = new Set(["core:./switch"]);

const problems = [];
const packages = ["core", "runtime", "motion", "dnd", "virtual", "query", "date", "date-fns", "react", "web", "testing", "shortcuts", "icons", "styles", "canvas"];

for (const name of packages) {
  const dir = join(packagesDir, name);
  const manifestPath = join(dir, "package.json");
  if (!existsSync(manifestPath)) {
    continue;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const entry = manifest.exports?.["."];
  // A stylesheet-only package publishes subpaths and no module root; there is no
  // module surface to compare, so it is out of scope for this check.
  if (entry === undefined) {
    continue;
  }
  const entryPath = resolveSourceForExport(dir, entry);
  if (entryPath === undefined || !existsSync(entryPath)) {
    problems.push(`${name}: root export "${JSON.stringify(entry)}" does not exist`);
    continue;
  }
  const rootNames = reachableNames(entryPath);

  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    if (subpath === "." || !subpath.startsWith("./")) {
      continue;
    }
    const raw = extractExportPath(target);
    if (typeof raw === "string" && /\.(css|json)$/.test(raw)) {
      continue;
    }
    const file = resolveSourceForExport(dir, target);
    if (file === undefined || !existsSync(file)) {
      problems.push(`${name}: subpath "${subpath}" points at a missing file`);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(file)) {
      continue;
    }
    if (RENAMED_SUBPATHS.has(name + ":" + subpath)) {
      continue;
    }
    const subNames = exportedNames(readFileSync(file, "utf8"));
    const missing = [...subNames].filter((exported) => !rootNames.has(exported));
    if (missing.length > 0) {
      problems.push(
        `${name}: "${subpath}" exports ${missing.join(", ")} but the root entry does not`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error("Public exports:");
  for (const problem of problems) {
    console.error("  - " + problem);
  }
  process.exit(1);
}
console.log("public exports: every subpath module is reachable from its package root");