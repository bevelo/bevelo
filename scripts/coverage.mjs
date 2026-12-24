#!/usr/bin/env node
// Coverage for every package that has a test suite, from one command.
//
// One gate for every package, so no package can quietly drop below its number
// because nobody ran `--coverage` there. Two files make
// it work: coverage.json holds the thresholds, and each package's vite config
// decides what counts (which src files, which provider). The script only runs,
// reports and judges.
//
// Four decisions worth naming:
//
// 1. The thresholds are handed to vitest as `--coverage.thresholds.*`, so the
//    run itself fails with the number it failed on. The script then re-reads
//    the json summary and judges again from its own copy: vitest's own table is
//    per file and easy to lose in a long log, and a gate whose evidence is not
//    in the output is a gate nobody can check. Passing the flags down also
//    means a package config cannot disagree with coverage.json: the command
//    line wins over whatever the config said.
// 2. The summary reporter is `text` plus `json-summary`, not `html`. A CI run
//    needs the numbers, not a directory of pages; the html report would be
//    regenerated and rewritten for every package on every run and never read.
// 3. The per-package table is vitest's own, printed between a heading that
//    names the package and the thresholds it is judged by. "One table per
//    package" is the point: a merged table over fourteen packages would tell a
//    reader which package is weakest only by columns of numbers with no
//    headers.
// 4. A threshold under the floor (60) is refused before any test runs. That is
//    deliberate: the easiest way to make a red gate green is to lower the
//    number, and a number under the floor stops describing the package at all.
//    Lowering one on purpose is a change to this script and to coverage.json,
//    which is a conversation, not a keystroke.
//
// `--only core,vue` runs those packages alone; the gate file is still checked whole.
//
// The one exception to "every package": a package with no test suite (styles)
// has nothing to measure and no gate to enforce, so it is skipped by both the
// discovery and coverage.json.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createCoverageMap } from "@vitest/istanbul-lib-coverage";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const gatePath = join(root, "coverage.json");
const packagesDir = join(root, "packages");

/** The four numbers a gate is written in, in the order a table reads them. */
const metrics = ["statements", "branches", "functions", "lines"];
/** How wide a heading's rule is; wide enough for the longest package name. */
const ruleWidth = 78;
/** The lowest a threshold may sit. See decision 4 in the header. */
const floor = 60;

/** The workspace's own vp binary: every package runs the same toolchain. */
const vpBin = join(root, "node_modules", ".bin", process.platform === "win32" ? "vp.cmd" : "vp");

/** A report row: what one package measured and whether it cleared its gate. */
class Report {
  constructor(name, gate) {
    this.name = name;
    this.gate = gate;
    this.measured = undefined;
    this.failure = undefined;
  }
}

function readJson(file, what) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(`cannot read ${what}: ${relative(root, file)} does not exist`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${what} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * The gate as a Map of package name to four percentages, validated before a
 * single suite runs so a bad gate costs a second rather than a full coverage
 * pass. Unknown metric names are a typo in the gate, not a default: a threshold
 * that is silently missing is a package nobody is measuring.
 */
function readGate() {
  const data = readJson(gatePath, "coverage.json");
  const entries = data?.packages;
  if (entries === undefined || entries === null || typeof entries !== "object" || Array.isArray(entries)) {
    throw new Error('coverage.json has no "packages" object');
  }
  const gate = new Map();
  for (const [name, entry] of Object.entries(entries)) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`coverage.json: ${name} must be an object of thresholds`);
    }
    for (const key of Object.keys(entry)) {
      if (!metrics.includes(key)) {
        throw new Error(`coverage.json: ${name} names an unknown metric "${key}" (expected ${metrics.join(", ")})`);
      }
    }
    const threshold = {};
    for (const metric of metrics) {
      const value = entry[metric];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`coverage.json: ${name} has no numeric ${metric} threshold`);
      }
      if (value > 100) {
        throw new Error(`coverage.json: ${name}'s ${metric} threshold is over 100%`);
      }
      if (value < floor) {
        throw new Error(
          `coverage.json: ${name}'s ${metric} threshold is ${value}%, under the ${floor}% floor. ` +
            "A gate that low measures nothing; raise it, or change the floor in scripts/coverage.mjs deliberately.",
        );
      }
      threshold[metric] = value;
    }
    gate.set(name, threshold);
  }
  return gate;
}

/**
 * The packages that have a test suite: a package.json, a `test` script and a
 * test directory. Sorted by name, so two runs print the same report.
 */
function discoverPackages() {
  const found = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = join(packagesDir, entry.name);
    const manifestPath = join(dir, "package.json");
    if (!existsSync(manifestPath)) {
      continue;
    }
    const manifest = readJson(manifestPath, entry.name + "/package.json");
    const hasTestScript = typeof manifest.scripts === "object" && manifest.scripts !== null && "test" in manifest.scripts;
    if (!hasTestScript || !existsSync(join(dir, "test"))) {
      continue;
    }
    found.push({ name: typeof manifest.name === "string" ? manifest.name : entry.name, dir });
  }
  found.sort((left, right) => left.name.localeCompare(right.name));
  return found;
}

/** A heading per package, so the table that follows is unmistakably its own. */
function heading(text) {
  const pad = Math.max(0, ruleWidth - text.length - 3);
  console.log("\n\u2500\u2500 " + text + " " + "\u2500".repeat(pad));
}

/**
 * Runs one package's suite with coverage and its gate. Returns the report row;
 * writes the suite's own output straight through, because that is the table.
 */
function runPackage(pkg, gateway) {
  const report = new Report(pkg.name, gateway);
  const threshold = report.gate;
  const browserConfig = join(pkg.dir, "vite.browser.config.ts");
  const mergesBrowserCoverage = pkg.name === "@bevelo/web" && existsSync(browserConfig);
  const args = [
    "test",
    "run",
    "--coverage",
    // The merged package needs its config's json reporter as well as the human
    // table; repeating reporter flags here would replace that list instead of
    // adding to it.
    ...(mergesBrowserCoverage ? [] : ["--coverage.reporter=text", "--coverage.reporter=json-summary"]),
    // A merged package is judged after the jsdom and browser maps are unioned.
    // Applying the final threshold to either half would fail the partial evidence
    // even when the union passes.
    ...(mergesBrowserCoverage ? [] : metrics.map((metric) => `--coverage.thresholds.${metric}=${threshold[metric]}`)),
  ];
  heading(
    `${pkg.name} \u00b7 threshold ${metrics.map((metric) => threshold[metric]).join("/")} statements/branches/functions/lines`,
  );
  const started = Date.now();
  const result = spawnSync(vpBin, args, {
    cwd: pkg.dir,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: process.stdout.isTTY ? "1" : "0" },
  });
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  if (result.error !== undefined) {
    report.failure = "could not start vp: " + result.error.message;
    console.log("  " + report.failure);
    return report;
  }
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  if (result.status !== 0) {
    report.failure = "the suite or its coverage gate failed (exit " + String(result.status) + ")";
  }

  let summary;
  if (mergesBrowserCoverage) {
    const browserStarted = Date.now();
    const browserResult = spawnSync(vpBin, ["test", "run", "--config", "vite.browser.config.ts", "--coverage"], {
      cwd: pkg.dir,
      encoding: "utf8",
      env: { ...process.env, FORCE_COLOR: process.stdout.isTTY ? "1" : "0" },
    });
    if (browserResult.error !== undefined) {
      report.failure ??= "could not start the browser coverage suite: " + browserResult.error.message;
    }
    if (browserResult.stdout) {
      process.stdout.write(browserResult.stdout);
    }
    if (browserResult.stderr) {
      process.stderr.write(browserResult.stderr);
    }
    if (browserResult.status !== 0) {
      report.failure ??= "the browser coverage suite failed (exit " + String(browserResult.status) + ")";
    }
    const jsdomFinalPath = join(pkg.dir, "coverage", "coverage-final.json");
    const browserFinalPath = join(pkg.dir, "coverage", "browser", "coverage-final.json");
    if (!existsSync(jsdomFinalPath)) {
      report.failure ??= "no jsdom coverage/coverage-final.json was written";
      return report;
    }
    if (!existsSync(browserFinalPath)) {
      report.failure ??= "no browser coverage/browser/coverage-final.json was written";
      return report;
    }
    const merged = createCoverageMap(readJson(jsdomFinalPath, relative(root, jsdomFinalPath)));
    merged.merge(createCoverageMap(readJson(browserFinalPath, relative(root, browserFinalPath))));
    summary = merged.getCoverageSummary().toJSON();
    const mergedFinalPath = join(pkg.dir, "coverage", "coverage-merged-final.json");
    const mergedSummaryPath = join(pkg.dir, "coverage", "coverage-merged-summary.json");
    writeFileSync(mergedFinalPath, JSON.stringify(merged.toJSON()));
    writeFileSync(mergedSummaryPath, JSON.stringify({ total: summary }, null, 2));
    const browserElapsed = ((Date.now() - browserStarted) / 1000).toFixed(1);
    console.log(`  → browser coverage merged (${browserElapsed}s)`);
  } else {
    // The measured numbers come from the reporter's own summary, not from the text
    // table: the table is for a reader, the json is for the judgement.
    const summaryPath = join(pkg.dir, "coverage", "coverage-summary.json");
    if (!existsSync(summaryPath)) {
      report.failure ??= "no coverage/coverage-summary.json was written";
      return report;
    }
    summary = readJson(summaryPath, relative(root, summaryPath)).total;
  }
  const measured = {};
  for (const metric of metrics) {
    const cell = summary?.[metric];
    const pct = cell?.pct;
    if (typeof pct !== "number" || !Number.isFinite(pct)) {
      report.failure ??= "the summary has no " + metric + " percentage";
      return report;
    }
    measured[metric] = pct;
    if (pct < threshold[metric]) {
      report.failure ??= `${metric} at ${pct}% is under the ${threshold[metric]}% threshold`;
    }
  }
  report.measured = measured;
  console.log(`  \u2192 measured ${measured.statements}% statements, ${measured.branches}% branches, ${measured.functions}% functions, ${measured.lines}% lines (${elapsed}s)`);
  return report;
}

/**
 * One row per package: measured over threshold, so a reader can see both the
 * number that passed and how much room it had. The gate column is the verdict
 * this script exits on.
 */
function printReport(reports) {
  const nameWidth = Math.max(8, ...reports.map((report) => report.name.length));
  const rows = reports.map((report) => ({
    name: report.name,
    cells: metrics.map((metric) => {
      const value = report.measured?.[metric];
      return value === undefined ? "—" : `${value}% / ${report.gate[metric]}%`;
    }),
    verdict: report.failure === undefined ? "pass" : "FAIL",
  }));
  // Widths come from the rows, not a guess: "100% / 98%" and "84.72% / 82%" are
  // different lengths, and a table that shifts per column is harder to scan.
  const widths = metrics.map((metric, index) =>
    Math.max(metric.length, ...rows.map((row) => row.cells[index].length)),
  );
  const cells = (values) => values.map((value, index) => value.padStart(widths[index])).join("  ");
  console.log("\nCoverage gate (" + reports.length + " packages, from coverage.json)");
  console.log("  " + "package".padEnd(nameWidth) + "  " + cells(metrics) + "  gate");
  for (const row of rows) {
    console.log("  " + row.name.padEnd(nameWidth) + "  " + cells(row.cells) + "  " + row.verdict);
  }
  const scopes = [];
  for (const report of reports) {
    const dirName = report.name.replace(/^@bevelo\//, "");
    const cfgPath = join(packagesDir, dirName, "vite.config.ts");
    if (!existsSync(cfgPath)) continue;
    const cfg = readFileSync(cfgPath, "utf8");
    const excludeMatch = cfg.match(/exclude:\s*\[([^\]]*)\]/s);
    const includeMatch = cfg.match(/include:\s*\[([^\]]*)\]/s);
    const excludes = excludeMatch
      ? [...excludeMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])
      : [];
    const includes = includeMatch
      ? [...includeMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])
      : [];
    const nonStandardIncludes = includes.filter((p) => !p.startsWith("src/**/*"));
    if (excludes.length > 0 || nonStandardIncludes.length > 0) {
      const parts = [];
      if (nonStandardIncludes.length > 0) {
        parts.push(`include=[${nonStandardIncludes.join(", ")}]`);
      }
      if (excludes.length > 0) {
        parts.push(`exclude=[${excludes.join(", ")}]`);
      }
      scopes.push(`  - ${report.name}: ${parts.join(" ")}`);
    }
  }
  if (scopes.length > 0) {
    console.log("\nCoverage scope exclusions (files NOT measured in the percentages above):");
    for (const line of scopes) {
      console.log(line);
    }
  }
  const failures = reports.filter((report) => report.failure !== undefined);
  if (failures.length === 0) {
    console.log("\ncoverage: every package met its gate");
    return;
  }
  console.error("\ncoverage: " + failures.length + " package(s) missed their gate");
  for (const report of failures) {
    console.error("  - " + report.name + ": " + report.failure);
  }
  process.exitCode = 1;
}

function main() {
  if (!existsSync(vpBin)) {
    throw new Error("no " + relative(root, vpBin) + " — run pnpm install first");
  }
  const gate = readGate();
  const packages = discoverPackages();
  if (packages.length === 0) {
    throw new Error("no package with a test suite was found under packages/");
  }
  const names = new Set(packages.map((pkg) => pkg.name));
  for (const name of gate.keys()) {
    if (!names.has(name)) {
      throw new Error(`coverage.json names ${name}, which is not a package with a test suite`);
    }
  }
  for (const name of names) {
    if (!gate.has(name)) {
      throw new Error(`coverage.json has no thresholds for ${name}; every package with a test suite needs one`);
    }
  }
  const only = parseArgs({ options: { only: { type: "string" } } }).values.only?.split(",").map((name) => `@bevelo/${name}`);
  for (const name of only ?? []) {
    if (!names.has(name)) {
      throw new Error(`--only names ${name}, which is not a package with a test suite`);
    }
  }
  const reports = [];
  for (const pkg of packages.filter(({ name }) => only === undefined || only.includes(name))) {
    reports.push(runPackage(pkg, gate.get(pkg.name)));
  }
  printReport(reports);
}

try {
  main();
} catch (error) {
  console.error("coverage: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
