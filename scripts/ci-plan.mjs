#!/usr/bin/env node
// Decides which jobs of .github/workflows/ci.yml a change needs, and afterwards
// whether the jobs it chose passed. The rules are in lib/affected.mjs.
//
// Usage:
//   node scripts/ci-plan.mjs                      # what the branch needs against origin/main
//   node scripts/ci-plan.mjs --base <ref>
//   node scripts/ci-plan.mjs --all                # every job
//   node scripts/ci-plan.mjs --all --reuse        # what a push to main runs: nothing when its
//                                                 # pull request passed on the same content
//   node scripts/ci-plan.mjs --base HEAD^1 --record   # also names the record a pass leaves
//   NEEDS='<needs context>' node scripts/ci-plan.mjs --verdict [--complete]

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { plan, problems, repositoryGraph } from "./lib/affected.mjs";
import { recordOf, reusableRunOf } from "./lib/reuse.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const { values } = parseArgs({
  options: {
    all: { type: "boolean", default: false },
    reuse: { type: "boolean", default: false },
    record: { type: "boolean", default: false },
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

/** The pull request run that already passed on this commit's content, if GitHub can name one. */
function passedRun() {
  try {
    const { run, because } = reusableRunOf(root, process.env.GITHUB_REPOSITORY);
    if (run === undefined) console.error(`A full run: ${because}.`);
    return run;
  } catch (error) {
    console.error(`::warning::A full run, because the passed runs could not be read: ${error.message.split("\n")[0]}`);
    return undefined;
  }
}

if (values.verdict) {
  const needs = JSON.parse(process.env.NEEDS ?? "{}");
  for (const [job, { result }] of Object.entries(needs)) console.log(`${job}: ${result}`);
  const found = problems(needs, values.complete);
  for (const problem of found) console.error(`::error::${problem}`);
  if (found.length > 0) process.exitCode = 1;
} else {
  const reused = values.reuse ? passedRun() : undefined;
  const result =
    reused === undefined
      ? plan(repositoryGraph(root), values.all ? undefined : changedFiles(values.base))
      : { because: `${reused.html_url} passed on the same content`, selected: [], tests: [] };
  if (values.record) result.record = recordOf(root);
  console.log(JSON.stringify(result, null, 2));
  if (process.env.GITHUB_OUTPUT !== undefined) {
    if (reused !== undefined) console.log(`::notice::No job runs: ${result.because}.`);
    const lines = Object.entries(result)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(""));
  }
}
