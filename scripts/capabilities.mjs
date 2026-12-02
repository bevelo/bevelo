#!/usr/bin/env node
// Prints and validates capabilities.json.
//
// The registry is the contract between a domain package, its adapters and the
// components: a component may only use a capability whose status is "owned" or
// "adapted", and every non-owned entry must say why (so "we do not have this" is
// a recorded decision, not an omission).
//
// A claim is only a claim if the code agrees: every export a capability names is
// looked up in the package it points at (a `.css` export is looked up as a file).
// That is the whole reason this is a script and not a paragraph in a README.
//
// Exit code 1 means the registry is invalid, which is what CI runs.

import "../examples/scripts/ts-hooks.mjs";

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const path = join(here, "..", "capabilities.json");
const registry = JSON.parse(readFileSync(path, "utf8"));

const STATUSES = new Set(["owned", "adapted", "absent"]);
const problems = [];
const ids = new Set();

for (const [domain, entries] of Object.entries(registry.domains)) {
  if (!Array.isArray(entries) || entries.length === 0) {
    problems.push(domain + ": no capabilities declared");
    continue;
  }
  for (const entry of entries) {
    if (!entry.id || !entry.id.startsWith(domain + ".")) {
      problems.push(domain + ": id must start with \"" + domain + ".\": " + entry.id);
    }
    if (ids.has(entry.id)) {
      problems.push("duplicate id: " + entry.id);
    }
    ids.add(entry.id);
    if (!STATUSES.has(entry.status)) {
      problems.push(entry.id + ": unknown status " + entry.status);
    }
    if (!entry.summary) {
      problems.push(entry.id + ": missing summary");
    }
    if (entry.status === "owned" && (!entry.exports || entry.exports.length === 0)) {
      problems.push(entry.id + ": an owned capability must name the exports that provide it");
    }
    if (entry.status !== "owned" && !entry.note) {
      problems.push(entry.id + ": a " + entry.status + " capability must explain itself");
    }
  }
}

const rows = Object.entries(registry.domains).flatMap(([domain, entries]) =>
  entries.map((entry) => [domain, entry.id, entry.status, entry.summary]),
);
const widths = [0, 1].map((column) =>
  rows.reduce((max, row) => Math.max(max, row[column].length), 0),
);
for (const row of rows) {
  console.log(
    row[0].padEnd(widths[0]) + "  " + row[1].padEnd(widths[1]) + "  " + row[2].padEnd(7) + "  " + row[3],
  );
}

// Verify the claims. Each capability names a package when it is not the domain's
// own (date tokens live in date-fns, core capabilities in core), and every export
// must actually be there.
const packages = new Map();
for (const [domain, entries] of Object.entries(registry.domains)) {
  for (const entry of entries) {
    if (entry.status !== "owned") {
      continue;
    }
    const packageName = entry.package ?? "@bevelo/" + domain;
    let loaded = packages.get(packageName);
    if (loaded === undefined) {
      const packageDir = join(here, "..", "packages", packageName.replace("@bevelo/", ""));
      const entryPoint = join(packageDir, "src", "index.ts");
      try {
        loaded = existsSync(entryPoint) ? await import(pathToFileURL(entryPoint).href) : null;
      } catch (error) {
        problems.push(
          packageName + ": could not be loaded to check its exports (" + String(error).split("\n")[0] + ")",
        );
        loaded = null;
      }
      packages.set(packageName, loaded);
    }
    for (const name of entry.exports ?? []) {
      if (name.endsWith(".css")) {
        const file = join(here, "..", "packages", packageName.replace("@bevelo/", ""), "src", name);
        if (!existsSync(file)) {
          problems.push(entry.id + ": " + name + " is not a stylesheet in " + packageName);
        }
        continue;
      }
      if (loaded === null) {
        continue;
      }
      if (!(name in loaded)) {
        problems.push(entry.id + ": " + packageName + " has no export named " + name);
      }
    }
  }
}

const counts = { owned: 0, adapted: 0, absent: 0 };
for (const entry of Object.values(registry.domains).flat()) counts[entry.status] += 1;
console.log("\n" + counts.owned + " owned, " + counts.adapted + " adapted, " + counts.absent + " absent");

if (problems.length > 0) {
  console.error("\nInvalid registry:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
