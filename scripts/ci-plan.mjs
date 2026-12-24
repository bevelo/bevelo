#!/usr/bin/env node
// Decides which jobs of .github/workflows/ci.yml a change needs, and afterwards
// whether the jobs it chose passed. The rules are in lib/affected.mjs.
//
// Usage:
//   node scripts/ci-plan.mjs                      # what the branch needs against origin/main
//   node scripts/ci-plan.mjs --base <ref>
//   node scripts/ci-plan.mjs --all                # what a push to main runs
//   NEEDS='<needs context>' node scripts/ci-plan.mjs --verdict [--complete]

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { plan, problems, repositoryGraph } from "./lib/affected.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const { values } = parseArgs({
  options: {
    all: { type: "boolean", default: false },
    base: { type: "string", default: "origin/main" },
    verdict: { type: "boolean", default: false },
    complete: { type: "boolean", default: false },
  },
});

function changedFiles(base) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  const from = git("merge-base", base, "HEAD").trim();
  // Without rename detection a moved file counts in the package it left as well.
  return git("diff", "--name-only", "--no-renames", "-z", from).split("\0").filter(Boolean);
}

if (values.verdict) {
  const needs = JSON.parse(process.env.NEEDS ?? "{}");
  for (const [job, { result }] of Object.entries(needs)) console.log(`${job}: ${result}`);
  const found = problems(needs, values.complete);
  for (const problem of found) console.error(`::error::${problem}`);
  if (found.length > 0) process.exitCode = 1;
} else {
  const result = plan(repositoryGraph(root), values.all ? undefined : changedFiles(values.base));
  console.log(JSON.stringify(result, null, 2));
  if (process.env.GITHUB_OUTPUT !== undefined) {
    const lines = Object.entries(result)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(""));
  }
}
