#!/usr/bin/env node
// Node 22 engine micro-benchmark runner for @bevelo/motion, @bevelo/canvas,
// @bevelo/dom, @bevelo/shortcuts, and @bevelo/core/primitives.
//
// Usage:
//   node bench/perf/run-engines.mjs                  run and print timings + checksum status
//   node bench/perf/run-engines.mjs --save-baseline  run and save results/engines-baseline.json
//   node bench/perf/run-engines.mjs --compare        run and compare against results/engines-baseline.json
//   node bench/perf/run-engines.mjs --no-build       reuse dist-node/micro-engines.mjs
//   node bench/perf/run-engines.mjs --build-only     bundle and stop
//
// BENCH_SOURCE_ROOT points the bundle at another checkout's packages (a clean
// worktree of the base commit, say), BENCH_OUT_DIR names the bundle directory and
// BENCH_BASELINE the baseline file, so two trees can be measured side by side;
// ab.mjs then runs single cases from both bundles interleaved in one process.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { arch, cpus, loadavg, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite-plus";
import { round, summarize } from "./lib/stats.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const repoRoot = process.env.BENCH_SOURCE_ROOT ? resolve(process.env.BENCH_SOURCE_ROOT) : resolve(root, "../..");
const outDir = join(root, "results");
const baselinePath = process.env.BENCH_BASELINE ? resolve(process.env.BENCH_BASELINE) : join(outDir, "engines-baseline.json");

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const saveBaseline = flag("--save-baseline");
const compareMode = flag("--compare");
const noBuild = flag("--no-build");
const buildOnly = flag("--build-only");

const WARMUP = 5;
const SAMPLES = 15;

const alias = [
  { find: /^@bevelo\/canvas\/(.+)$/, replacement: resolve(repoRoot, "packages/canvas/src/$1.ts") },
  { find: /^@bevelo\/canvas$/, replacement: resolve(repoRoot, "packages/canvas/src/index.ts") },
  { find: /^@bevelo\/core\/platform$/, replacement: resolve(repoRoot, "packages/core/src/platform.ts") },
  { find: /^@bevelo\/core\/primitives\/(.+)$/, replacement: resolve(repoRoot, "packages/core/src/primitives/$1.ts") },
  { find: /^@bevelo\/core\/(.+)$/, replacement: resolve(repoRoot, "packages/core/src/$1.ts") },
  { find: /^@bevelo\/core$/, replacement: resolve(repoRoot, "packages/core/src/index.ts") },
  { find: /^@bevelo\/date\/(.+)$/, replacement: resolve(repoRoot, "packages/date/src/$1.ts") },
  { find: /^@bevelo\/date$/, replacement: resolve(repoRoot, "packages/date/src/index.ts") },
  { find: /^@bevelo\/dom$/, replacement: resolve(repoRoot, "packages/dom/src/index.ts") },
  { find: /^@bevelo\/shortcuts$/, replacement: resolve(repoRoot, "packages/shortcuts/src/index.ts") },
  { find: /^@bevelo\/runtime\/geometry$/, replacement: resolve(repoRoot, "packages/runtime/src/pure/geometry.ts") },
  { find: /^@bevelo\/runtime\/store$/, replacement: resolve(repoRoot, "packages/runtime/src/pure/store.ts") },
  { find: /^@bevelo\/runtime\/(.+)$/, replacement: resolve(repoRoot, "packages/runtime/src/$1.ts") },
  { find: /^@bevelo\/runtime$/, replacement: resolve(repoRoot, "packages/runtime/src/index.ts") },
  { find: /^@bevelo\/dnd\/state$/, replacement: resolve(repoRoot, "packages/dnd/src/pure/state.ts") },
  { find: /^@bevelo\/virtual\/core$/, replacement: resolve(repoRoot, "packages/virtual/src/pure/index.ts") },
  { find: /^@bevelo\/motion\/flip$/, replacement: resolve(repoRoot, "packages/motion/src/live/flip.ts") },
  { find: /^@bevelo\/motion\/presence$/, replacement: resolve(repoRoot, "packages/motion/src/live/presence.ts") },
  { find: /^@bevelo\/motion\/spring-value$/, replacement: resolve(repoRoot, "packages/motion/src/live/spring-value.ts") },
  { find: /^@bevelo\/motion\/(.+)$/, replacement: resolve(repoRoot, "packages/motion/src/$1.ts") },
  { find: /^@bevelo\/motion$/, replacement: resolve(repoRoot, "packages/motion/src/index.ts") },
  { find: /^@bevelo\/query\/core$/, replacement: resolve(repoRoot, "packages/query/src/pure/index.ts") },
  { find: /^@bevelo\/query\/(.+)$/, replacement: resolve(repoRoot, "packages/query/src/$1.ts") },
  { find: /^@bevelo\/query$/, replacement: resolve(repoRoot, "packages/query/src/live/index.ts") },
];

if (!noBuild) {
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    mode: "production",
    resolve: { alias },
    build: {
      ssr: join(root, "src", "micro-engines.ts"),
      outDir: join(root, process.env.BENCH_OUT_DIR ?? "dist-node"),
      emptyOutDir: false,
      minify: "esbuild",
      target: "node22",
      rolldownOptions: { output: { format: "es", entryFileNames: "micro-engines.mjs" } },
    },
    ssr: { noExternal: true },
  });
}

if (buildOnly) process.exit(0);

const env = {
  date: new Date().toISOString(),
  platform: `${platform()}-${arch()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  cores: cpus().length,
  node: process.version,
  loadavg: loadavg().map((x) => round(x)),
  warmup: WARMUP,
  samples: SAMPLES,
};

console.log(`engines: ${env.platform}, ${env.cpu} x ${env.cores}, load ${env.loadavg.join(" ")}, node ${env.node}`);
if (env.loadavg[0] > env.cores * 0.75) {
  console.log(`engines: warning: load average ${env.loadavg[0]} on ${env.cores} cores; timings may carry host noise`);
}

const mod = await import(pathToFileURL(join(root, process.env.BENCH_OUT_DIR ?? "dist-node", "micro-engines.mjs")).href);
const rawCases = mod.runMicroEngines({ warmup: WARMUP, samples: SAMPLES });

const errors = [];
const results = rawCases.map((c) => {
  const ok = c.checksum === c.expected;
  if (!ok) {
    errors.push(`${c.name}: checksum ${c.checksum} != replay ${c.expected}`);
  }
  const stats = summarize(c.samples);
  const fastest = Math.min(...c.samples);
  const unitMin = Math.min(...c.units);
  return {
    name: c.name,
    bound: c.bound,
    unit: "ns/op",
    n: stats.n,
    median: round(stats.median),
    p95: round(stats.p95),
    min: round(stats.min),
    max: round(stats.max),
    fastest: round(fastest),
    unitMs: round(unitMin, 4),
    normalized: round(fastest / unitMin, 2),
    checksum: c.checksum,
    expected: c.expected,
    checksumOk: ok,
  };
});

if (!compareMode) {
  console.log("");
  console.log(`${"case".padEnd(40)} ${"median".padStart(10)} ${"p95".padStart(10)} ${"min..max".padStart(18)}  checksum`);
  console.log(`${"-".repeat(40)} ${"-".repeat(10)} ${"-".repeat(10)} ${"-".repeat(18)}  --------`);
  for (const r of results) {
    const range = `${r.min}..${r.max}`;
    const ck = r.checksumOk ? `ok (${r.checksum})` : `FAIL (${r.checksum} != ${r.expected})`;
    console.log(
      `${r.name.padEnd(40)} ${String(r.median).padStart(10)} ${String(r.p95).padStart(10)} ${range.padStart(18)}  ${ck}`,
    );
  }
}

if (saveBaseline) {
  if (errors.length > 0) {
    console.error(`\nengines: refusing to save baseline with ${errors.length} checksum error(s)`);
    for (const err of errors) console.error(`  error: ${err}`);
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(baselinePath, JSON.stringify({ env, cases: results }, null, 2) + "\n");
  console.log(`\nengines: saved baseline to results/engines-baseline.json (${results.length} cases, 0 checksum errors)`);
}

if (compareMode) {
  if (!existsSync(baselinePath)) {
    console.error(`engines: missing baseline at ${baselinePath}; run with --save-baseline first`);
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const byName = new Map((baseline.cases ?? []).map((entry) => [entry.name, entry]));
  console.log("");
  console.log(
    `${"case".padEnd(40)} ${"before".padStart(10)} ${"after".padStart(10)} ${"speedup".padStart(9)} ${"p95".padStart(10)}  checksum`,
  );
  console.log(
    `${"-".repeat(40)} ${"-".repeat(10)} ${"-".repeat(10)} ${"-".repeat(9)} ${"-".repeat(10)}  --------`,
  );
  for (const r of results) {
    const prev = byName.get(r.name);
    const beforeStr = prev === undefined ? "n/a" : String(prev.median);
    const speedupStr =
      prev === undefined || r.median === 0 ? "n/a" : `${round(prev.median / r.median, 2)}x`;
    const same = prev === undefined || prev.checksum === r.checksum;
    if (!same) errors.push(`${r.name}: output checksum ${r.checksum} differs from baseline ${prev.checksum}`);
    const ck = !r.checksumOk ? "FAIL" : same ? "ok" : "DIFFERS";
    console.log(
      `${r.name.padEnd(40)} ${beforeStr.padStart(10)} ${String(r.median).padStart(10)} ${speedupStr.padStart(9)} ${String(r.p95).padStart(10)}  ${ck}`,
    );
  }
}

if (errors.length > 0) {
  console.error(`\nengines: ${errors.length} checksum verification error(s):`);
  for (const err of errors) console.error(`  error: ${err}`);
  process.exit(1);
}

console.log(`\nengines: 0 checksum errors across ${results.length} cases`);
