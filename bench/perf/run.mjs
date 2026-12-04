#!/usr/bin/env node
// Runtime benchmarks for Bevelo's engines against the libraries they replace.
//
//   node run.mjs                     every scenario, both sides, 7 runs each, plus the micro cases
//   node run.mjs --only dnd          scenarios whose id contains "dnd"
//   node run.mjs --reps 11           more runs per side
//   node run.mjs --check             the regression gate: micro cases plus a short Bevelo-only
//                                    browser subset, held against baseline.json
//   node run.mjs --check --update    rewrite this platform's entry in baseline.json
//   node run.mjs --no-build          reuse dist/ and dist-node/ from the last run
//   node run.mjs --micro-only        skip the browser scenarios
//
// Every browser run is a fresh page in headless Chrome at 1280 x 1000, CPU-throttled 4x, on a
// production build. The sides of a comparison alternate run by run. A run whose final state
// is wrong is an error, and any error fails the command.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { cpus, loadavg, platform, arch } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildApp, buildMicro } from "./lib/build.mjs";
import { launch, openRun, serve } from "./lib/browser.mjs";
import { METRICS, scenarios } from "./lib/scenarios.mjs";
import { round, summarize } from "./lib/stats.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name, fallback) => {
  const at = argv.indexOf(name);
  return at === -1 ? fallback : argv[at + 1];
};

const check = flag("--check");
const update = flag("--update");
const reps = Number(option("--reps", check ? 5 : 7));
const warmupRuns = Number(option("--warmup", 1));
const throttle = Number(option("--throttle", 4));
const only = option("--only", undefined);
const outDir = join(root, "results");

/** The scenarios and sides the gate runs: Bevelo's side of each scenario that names gated metrics. */
const GATED = ["dnd-list-1000", "virtual-100k-variable", "chat-prepend", "presence-200"];
/** Allowed slowdown of a median against its baseline. */
const TOLERANCE = { browser: 1.25, micro: 1.15, "micro-memory": 2 };
/** A px metric may also move by this much: a 0 px baseline cannot grow by a ratio. */
const PX_SLACK = 2;

const selected = flag("--micro-only") ? [] : scenarios.filter((s) => (check ? GATED.includes(s.id) : only === undefined || s.id.includes(only)));

if (!flag("--no-build")) {
  console.log("perf: building the fixture app and the micro cases");
  await buildApp(root);
  await buildMicro(root);
}

const env = {
  date: new Date().toISOString(),
  platform: `${platform()}-${arch()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  cores: cpus().length,
  loadavg: loadavg().map((x) => round(x)),
  node: process.version,
  throttle,
  reps,
  warmupRuns,
};
console.log(`perf: ${env.platform}, ${env.cpu} x ${env.cores}, load ${env.loadavg.join(" ")}, node ${env.node}, CPU throttle ${throttle}x`);
if (env.loadavg[0] > env.cores * 0.75) console.log(`perf: warning: load average ${env.loadavg[0]} on ${env.cores} cores; numbers will be noisy`);

// Micro cases: Node, no throttling, in batches; the checksum proves the timed ops ran. The
// gate divides each case's fastest batch over five attempts by the fastest calibration unit:
// a regression slows every batch, a burst of load on a shared machine slows some.
const micro = await import(pathToFileURL(join(root, "dist-node", "micro.mjs")).href);
const microSamples = check ? 11 : 15;
const attempts = Array.from({ length: check ? 5 : 1 }, () => micro.runMicro({ warmup: 5, samples: microSamples }));
const errors = [];
for (const c of attempts.flat()) {
  if (c.checksum !== c.expected) errors.push(`micro ${c.name}: checksum ${c.checksum} != replay ${c.expected}`);
}
const microResults = attempts[0].map((first, i) => {
  const all = attempts.map((cases) => cases[i]);
  const fastest = Math.min(...all.flatMap((c) => c.samples));
  const unit = Math.min(...all.flatMap((c) => c.units));
  return { name: first.name, bound: first.bound, unit: "ns/op", ...mapStats(summarize(first.samples)), fastest: round(fastest), normalized: fastest / unit };
});
for (const r of microResults) console.log(`  micro ${r.name.padEnd(44)} ${String(r.median).padStart(8)} ns/op  p95 ${r.p95}`);

function mapStats(s) {
  return { n: s.n, median: round(s.median), p95: round(s.p95), min: round(s.min), max: round(s.max) };
}

// Browser scenarios.
const server = await serve(join(root, "dist"));
const browser = await launch();
env.browser = browser.version();
console.log(`perf: ${env.browser}`);
const results = [];
const calibrations = [];
try {
  for (const scenario of selected) {
    const sides = check ? scenario.sides.slice(0, 1) : scenario.sides;
    const runs = Object.fromEntries(sides.map((side) => [side, []]));
    for (let rep = -warmupRuns; rep < reps; rep += 1) {
      const order = rep % 2 === 0 ? sides : [...sides].reverse();
      for (const side of order) {
        const run = await openRun(browser, server.origin, `f=${encodeURIComponent(side)}&${scenario.query}`, throttle);
        try {
          const metrics = await scenario.run(run);
          if (run.errors.length > 0) throw new Error(run.errors.join("; "));
          if (check) calibrations.push(await run.page.evaluate(() => window.__bench.calibrate()));
          if (rep >= 0) runs[side].push(metrics);
        } catch (error) {
          errors.push(`${scenario.id} ${side} run ${rep}: ${error.message.split("\n")[0]}`);
        } finally {
          await run.close();
        }
      }
    }
    const result = { id: scenario.id, title: scenario.title, gate: scenario.gate, sides: {} };
    for (const side of sides) {
      if (runs[side].length === 0) continue;
      result.sides[side] = Object.fromEntries(Object.keys(runs[side][0]).map((metric) => [metric, mapStats(summarize(runs[side].map((m) => m[metric])))]));
    }
    results.push(result);
    printScenario(result);
  }
} finally {
  await browser.close();
  await server.close();
}

function printScenario(result) {
  console.log(`\n${result.title} (${result.id})`);
  const sides = Object.keys(result.sides);
  for (const metric of Object.keys(result.sides[sides[0]] ?? {})) {
    const cells = sides.map((side) => {
      const s = result.sides[side][metric];
      return `${side.split("/")[1]} ${s.median} [${s.min}..${s.max}]`;
    });
    console.log(`  ${metric.padEnd(14)} ${cells.join("   ")}`);
  }
}

const browserCalibration = calibrations.length > 0 ? summarize(calibrations).median : null;
const report = { env, calibration: { browserMs: browserCalibration && round(browserCalibration) }, metrics: METRICS, micro: microResults, scenarios: results, errors };

mkdirSync(outDir, { recursive: true });
const name = check ? "check" : "report";
writeFileSync(join(outDir, `${name}.json`), JSON.stringify(report, null, 2) + "\n");
writeFileSync(join(outDir, `${name}.md`), markdown(report));
console.log(`\nperf: wrote results/${name}.json and results/${name}.md`);

function markdown({ env: e, micro: m, scenarios: list, errors: errs }) {
  const lines = [
    "# Bevelo runtime benchmarks",
    "",
    `${e.date}. ${e.platform}, ${e.cpu} x ${e.cores}, load ${e.loadavg.join(" ")} at start. ${e.browser}, headless, 1280 x 1000, CPU throttle ${e.throttle}x, production build. ${e.reps} runs per side after ${e.warmupRuns} warmup run, sides alternating; each cell is the median, then [min..max] over runs.`,
    "",
  ];
  for (const result of list) {
    const sides = Object.keys(result.sides);
    lines.push(`## ${result.title}`, "", `| metric | ${sides.join(" | ")} |`, `| --- | ${sides.map(() => "---").join(" | ")} |`);
    for (const metric of Object.keys(result.sides[sides[0]] ?? {})) {
      const info = METRICS[metric];
      const cells = sides.map((side) => {
        const s = result.sides[side]?.[metric];
        return s === undefined ? "n/a" : `${s.median} [${s.min}..${s.max}]`;
      });
      lines.push(`| ${info.label} (${info.unit}) | ${cells.join(" | ")} |`);
    }
    lines.push("");
  }
  lines.push("## Engine micro-benchmarks (Node, no throttling)", "", "| case | median ns/op | p95 | range |", "| --- | --- | --- | --- |");
  for (const r of m) lines.push(`| ${r.name} | ${r.median} | ${r.p95} | ${r.min}..${r.max} |`);
  lines.push("", errs.length === 0 ? "No run failed its state check." : `## Errors\n\n${errs.map((x) => `- ${x}`).join("\n")}`, "");
  return lines.join("\n");
}

// The gate.
let failed = errors.length > 0;
for (const error of errors) console.error(`perf: error: ${error}`);
if (check) {
  const baselinePath = join(root, "baseline.json");
  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : { platforms: {} };
  const current = gateValues();
  if (update) {
    if (failed) {
      console.error("perf: not updating the baseline from a run with errors");
    } else {
      baseline.platforms[env.platform] = { recorded: env.date, cpu: env.cpu, browser: env.browser, values: current };
      writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + "\n");
      console.log(`perf: baseline.json updated for ${env.platform}`);
    }
  } else {
    const entry = baseline.platforms[env.platform];
    if (entry === undefined) {
      // Another platform's numbers, even normalized, are not a baseline: Chrome's layout and V8's
      // JIT do not scale with the calibration the same way on every CPU. Report against the
      // nearest entry, gate nothing, and leave a candidate entry to commit.
      const nearest = Object.values(baseline.platforms)[0];
      writeFileSync(join(outDir, "baseline-candidate.json"), JSON.stringify({ [env.platform]: { recorded: env.date, cpu: env.cpu, browser: env.browser, values: current } }, null, 2) + "\n");
      console.log(`perf: no baseline for ${env.platform}; reporting only. results/baseline-candidate.json holds this run's entry.`);
      if (nearest !== undefined) compare(nearest.values, current);
    } else {
      failed = compare(entry.values, current) || failed;
    }
  }
}
const loadNow = loadavg()[0];
if (failed && check && loadNow > env.cores) console.error(`perf: the load average is ${round(loadNow)} on ${env.cores} cores; a FAIL on an oversubscribed machine can be noise, so rerun on a quiet one before acting on it`);
process.exit(failed ? 1 : 0);

/**
 * The gated numbers of this run. Times are divided by the calibration workload measured in
 * the same process (Node) or the same pages (Chrome), so the baseline survives a faster or
 * slower machine; px values are absolute.
 */
function gateValues() {
  const values = {};
  for (const r of microResults) values[`micro:${r.name}`] = { kind: r.bound === "memory" ? "micro-memory" : "micro", raw: r.median, value: round(r.normalized, 5) };
  for (const result of results) {
    const side = Object.keys(result.sides)[0];
    for (const metric of result.gate) {
      const s = result.sides[side]?.[metric];
      if (s === undefined) continue;
      const unit = METRICS[metric].unit;
      values[`${result.id}:${metric}`] = { kind: "browser", unit, raw: s.median, value: unit === "ms" ? round(s.median / browserCalibration, 5) : s.median };
    }
  }
  return values;
}

function compare(base, current) {
  let bad = false;
  console.log("\nperf: gate (median vs baseline, normalized by the calibration workload)");
  for (const [key, now] of Object.entries(current)) {
    const was = base[key];
    if (was === undefined) {
      console.log(`  new   ${key}: ${now.value} (no baseline)`);
      continue;
    }
    const tolerance = TOLERANCE[now.kind];
    const limit = now.unit === "px" ? Math.max(was.value * tolerance, was.value + PX_SLACK) : was.value * tolerance;
    const ratio = was.value === 0 ? (now.value === 0 ? 1 : Infinity) : now.value / was.value;
    const ok = now.value <= limit;
    bad ||= !ok;
    console.log(`  ${ok ? "ok  " : "FAIL"}  ${key}: ${now.value} vs ${was.value} (x${round(ratio, 3)}, limit x${tolerance}${now.unit === "px" ? ` or +${PX_SLACK}px` : ""}; raw ${now.raw})`);
  }
  for (const key of Object.keys(base)) if (!(key in current)) console.log(`  gone  ${key}`);
  return bad;
}
