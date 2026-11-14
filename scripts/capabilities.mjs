#!/usr/bin/env node
// Prints and validates capabilities.json.
//
// The registry is the contract between a domain package, its adapters and the
// components: a component may only use a capability whose status is "owned" or
// "adapted", and every non-owned entry must say why (so "we do not have this" is
// a recorded decision, not an omission).
//
// Exit code 1 means the registry is invalid, which is what CI runs.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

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

const counts = { owned: 0, adapted: 0, absent: 0 };
for (const entry of Object.values(registry.domains).flat()) counts[entry.status] += 1;
console.log("\n" + counts.owned + " owned, " + counts.adapted + " adapted, " + counts.absent + " absent");

if (problems.length > 0) {
  console.error("\nInvalid registry:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
