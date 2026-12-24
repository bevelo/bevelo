import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { JOBS, buildGraph, plan, problems, repositoryGraph } from "./lib/affected.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const graph = repositoryGraph(root);
const everything = plan(graph);
const suites = ({ tests }) => tests.flatMap(({ coverage }) => coverage.split(",")).filter(Boolean).sort();

test("a canvas change runs canvas, the gallery and nothing that drives the fixtures", () => {
  const result = plan(graph, ["packages/canvas/src/connector.ts"]);
  assert.deepEqual(result.selected, ["source", "packages", "playground", "tests"]);
  assert.deepEqual(result.tests, [{ name: "others", coverage: "canvas", examples: true }]);
  assert.equal(result.fixtures, false);
  assert.equal(result.build, "canvas,runtime");
  assert.equal(result.packed, "canvas");
  assert.match(result.typecheck, /@bevelo\/perf-bench/u);
});

test("the browser suites never open the gallery, which is why a canvas change skips them", () => {
  const found = spawnSync("git", ["grep", "-lE", "[?&]experiment|examples/experiments", "--", "e2e", "scripts/check-agent-parity.mjs"], { cwd: root, encoding: "utf8" });
  assert.deepEqual({ status: found.status, files: found.stdout }, { status: 1, files: "" });
});

test("a core change selects every job and every suite that uses core", () => {
  const result = plan(graph, ["packages/core/src/index.ts"]);
  assert.deepEqual(result.selected, JOBS);
  for (const name of ["core", "react", "solid", "svelte", "vue", "web", "shortcuts", "testing"]) assert.ok(suites(result).includes(name), name);
  for (const name of ["canvas", "ink", "runtime"]) assert.ok(!suites(result).includes(name), name);
});

test("a full run covers every suite in coverage.json and every typecheck", () => {
  assert.deepEqual(everything.selected, JOBS);
  const gated = Object.keys(JSON.parse(readFileSync(resolve(root, "coverage.json"), "utf8")).packages);
  assert.deepEqual(suites(everything).map((name) => `@bevelo/${name}`), gated.sort());
  assert.ok(everything.tests.some(({ examples }) => examples));
  for (const { name, scripts } of graph.values()) if (scripts.typecheck) assert.ok(everything.typecheck.includes(`--filter ${name}`), name);
});

for (const file of ["pnpm-lock.yaml", "package.json", "tsconfig.base.json", "coverage.json", "scripts/coverage.mjs", ".github/workflows/ci.yml", "some/new/place.ts", "packages/not-a-workspace/index.ts"]) {
  test(`${file} selects everything`, () => {
    assert.deepEqual({ ...plan(graph, ["packages/canvas/src/index.ts", file]), because: undefined }, { ...everything, because: undefined });
  });
}

test("a docs page runs the docs jobs only", () => {
  assert.deepEqual(plan(graph, ["apps/docs/src/content/docs/index.mdx"]).selected, ["source", "docs", "e2e-docs"]);
  assert.deepEqual(plan(graph, ["CHANGELOG.md"]).selected, ["source", "docs", "e2e-docs"]);
});

test("prose at the root runs the repository gates only", () => {
  assert.deepEqual(plan(graph, ["CONTRIBUTING.md", "docs/assets/logo-dark.svg"]).selected, ["source"]);
});

test("an example change runs the adapter suites that mount the examples", () => {
  const result = plan(graph, ["examples/components/button/solid/basic.tsx"]);
  for (const name of ["solid", "svelte", "vue"]) assert.ok(suites(result).includes(name), name);
  assert.ok(result.selected.includes("e2e-conformance"));
});

test("a gallery-only dependency reaches the suites once a fixture example imports it", () => {
  const repository = (button) => ({
    "packages/ink/package.json": JSON.stringify({ name: "@bevelo/ink", scripts: { test: "t" } }),
    "examples/package.json": JSON.stringify({ name: "@bevelo/examples", dependencies: { "@bevelo/ink": "workspace:*" } }),
    "examples/experiments/ink.tsx": 'import { ink } from "@bevelo/ink";',
    "examples/components/button.tsx": button,
    "apps/playground/package.json": JSON.stringify({ name: "@bevelo/playground", dependencies: { "@bevelo/examples": "workspace:*" } }),
    "apps/playground/src/main.ts": 'import { EXPERIMENTS } from "@bevelo/examples/experiments";',
    "apps/docs/package.json": JSON.stringify({ name: "@bevelo/docs", dependencies: { "@bevelo/examples": "workspace:*" } }),
  });
  const planned = (files) => plan(buildGraph(Object.keys(files), (file) => files[file]), ["packages/ink/src/index.ts"]).selected;
  assert.deepEqual(planned(repository("export {};")), ["source", "playground", "tests"]);
  assert.deepEqual(planned(repository('import { ink } from "@bevelo/ink";')), JOBS.filter((job) => job !== "packages"));
});

const needs = (selected, results, planned = "success") => ({
  plan: { result: planned, outputs: { selected: JSON.stringify(selected) } },
  ...Object.fromEntries(Object.entries(results).map(([job, result]) => [job, { result }])),
});

test("a skipped job passes only when the plan left it out", () => {
  assert.deepEqual(problems(needs(["source"], { source: "success", docs: "skipped" }), true), []);
  assert.deepEqual(problems(needs(["source", "docs"], { source: "success", docs: "skipped" }), true), ["docs: skipped"]);
  assert.deepEqual(problems(needs(["source"], { source: "success", e2e: "skipped" }), true), ["e2e: skipped"]);
});

test("failed and cancelled jobs, a failed plan and a job nobody waits for all fail", () => {
  assert.deepEqual(problems(needs(["source", "docs"], { source: "failure", docs: "cancelled" }), true), ["source: failure", "docs: cancelled"]);
  assert.deepEqual(problems(needs([], { source: "skipped" }, "failure"), true), ["plan: failure"]);
  assert.deepEqual(problems({}, true), ["plan: missing"]);
  assert.deepEqual(problems(needs(["source", "docs"], { source: "success" }), true), ["docs: selected, but not in needs"]);
});

test("the workflow has every job the plan can select", () => {
  const workflow = readFileSync(resolve(root, ".github/workflows/ci.yml"), "utf8");
  const jobs = [...workflow.slice(workflow.indexOf("\njobs:")).matchAll(/^ {2}([\w-]+):$/gmu)].map(([, job]) => job);
  assert.deepEqual(jobs.filter((job) => !["plan", "e2e", "ci"].includes(job)).sort(), [...JOBS].sort());
});
