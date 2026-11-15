#!/usr/bin/env node
// A size budget per package.
//
// This measures gzipped source, not a tree-shaken bundle: there is no bundler in
// this workspace to produce the latter, and the number that guards against the
// thing that actually goes wrong here (a copy-paste that doubles a module) is the
// source size. Budgets live in size-budget.json with headroom; a package that
// grows past its budget is either justified with a new number or trimmed.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const budgetPath = join(root, "size-budget.json");
if (!existsSync(budgetPath)) {
  console.log("size: no size-budget.json, nothing to check");
  process.exit(0);
}
const budget = JSON.parse(readFileSync(budgetPath, "utf8"));

function files(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...files(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const problems = [];
const report = [];
for (const [name, limit] of Object.entries(budget.limitBytes)) {
  const dir = join(root, "packages", name, "src");
  if (!existsSync(dir)) {
    continue;
  }
  const source = files(dir).map((file) => readFileSync(file, "utf8")).join("\n");
  const bytes = gzipSync(Buffer.from(source), { level: 9 }).length;
  report.push(`  ${name.padEnd(10)} ${String(bytes).padStart(7)} / ${String(limit).padStart(7)} bytes gzipped`);
  if (bytes > limit) {
    problems.push(`${name}: ${bytes} bytes gzipped, over the ${limit} budget`);
  }
}

if (report.length > 0 && process.argv.includes("--verbose")) {
  console.log(report.join("\n"));
}
if (problems.length > 0) {
  console.error("Size budgets:");
  for (const problem of problems) {
    console.error("  - " + problem);
  }
  process.exit(1);
}
console.log("size: every package is within its budget");
