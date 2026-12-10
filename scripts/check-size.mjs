#!/usr/bin/env node
// Size & tree-shaking budgets across packages, consumer subpaths and app-shaped fixtures.
//
// Three checks run together:
// 1. Source ceilings (`limitBytes`) catch unreviewed duplication per package.
// 2. Bundle budgets (`subpathBudgets`) build an isolated consumer entry (a package
//    `subpath`, or a repo-relative `fixture` file) the way an app ships it: one Vite
//    production build, fully minified, framework runtimes external, gzipped at level 9.
//    Each asserts a byte ceiling and zero cross-framework / unrelated-domain leakage.
// 3. Engine parity: an entry with `beats` names a `comparisons` fixture (the library it
//    replaces, from bench/size) built the same way, and must come out smaller.
//
//   node scripts/check-size.mjs              check everything
//   node scripts/check-size.mjs --verbose    also print every measurement
//   node scripts/check-size.mjs --only dnd   measure only bundles whose label contains "dnd"

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, minify } from "vite-plus";
import react from "@vitejs/plugin-react";
import { extractExportPath, resolveSourceForExport } from "./lib/package-exports.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const budgetPath = join(root, "size-budget.json");
if (!existsSync(budgetPath)) {
  console.log("size: no size-budget.json, nothing to check");
  process.exit(0);
}
const budget = JSON.parse(readFileSync(budgetPath, "utf8"));
const verbose = process.argv.includes("--verbose");
const packed = process.argv.includes("--packed");
const onlyAt = process.argv.indexOf("--only");
const only = onlyAt === -1 ? undefined : process.argv[onlyAt + 1];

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
  return out.sort();
}

const problems = [];
const report = [];

if (only === undefined && !packed) {
  for (const [name, limit] of Object.entries(budget.limitBytes ?? {})) {
    const dir = join(root, "packages", name, "src");
    if (!existsSync(dir)) {
      continue;
    }
    const source = files(dir).map((file) => readFileSync(file, "utf8")).join("\n");
    const bytes = gzipSync(Buffer.from(source), { level: 9 }).length;
    report.push(`  src ${name.padEnd(10)} ${String(bytes).padStart(7)} / ${String(limit).padStart(7)} bytes gzipped`);
    if (bytes > limit) {
      problems.push(`${name}: ${bytes} source bytes gzipped, over the ${limit} budget`);
    }
  }
}

function exportTarget(pkgDir, subpath) {
  const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  const exp = manifest.exports?.[subpath];
  if (exp === undefined) return undefined;
  if (!packed) {
    const resolved = resolveSourceForExport(pkgDir, exp);
    if (resolved !== undefined) return resolved;
  }
  const raw = extractExportPath(exp);
  if (raw === undefined) return undefined;
  const target = join(pkgDir, raw);
  if (packed && !existsSync(target)) {
    throw new Error(`size: ${target} does not exist; run pnpm build:packages before check:size:packed`);
  }
  return target;
}

/** `@bevelo/<pkg>[/sub]` resolves through that package's own exports map, from any importer. */
const workspaceResolver = {
  name: "bevelo-workspace-exports",
  enforce: "pre",
  resolveId(id) {
    const match = /^@bevelo\/([^/]+)(\/.*)?$/.exec(id);
    if (match === null) return null;
    const pkgDir = join(root, "packages", match[1]);
    if (!existsSync(join(pkgDir, "package.json"))) return null;
    const target = exportTarget(pkgDir, "." + (match[2] ?? ""));
    if (target === undefined) throw new Error(`size: ${id} is not exported by packages/${match[1]}`);
    // A plugin-resolved absolute file otherwise loses the package metadata a
    // normal consumer resolution carries, including the sideEffects field.
    return { id: target, packageJsonPath: join(pkgDir, "package.json") };
  },
};

const ADAPTERS = ["react", "vue", "solid", "svelte", "web"];
const EXTERNALS = [/^react(-dom)?(\/.*)?$/, "vue", /^solid-js(\/.*)?$/, /^svelte(\/.*)?$/];
const pkgRequire = (pkg) => createRequire(join(root, "packages", pkg, "package.json"));
const frameworkPlugins = {
  react: async () => [react()],
  vue: async () => [(await import(pkgRequire("vue").resolve("@vitejs/plugin-vue"))).default()],
  solid: async () => [(await import(pkgRequire("solid").resolve("vite-plugin-solid"))).default()],
  svelte: async () => [(await import(pkgRequire("svelte").resolve("@sveltejs/vite-plugin-svelte"))).svelte()],
};

/**
 * One production build of `entry`, as an app would ship it: an application build (not
 * library mode, whose ES output keeps whitespace), every export of the entry preserved,
 * esbuild minifying whitespace, syntax and identifiers, `import.meta.env.PROD` true.
 */
async function measure(entry, framework, cwd) {
  const result = await build({
    configFile: false,
    root: cwd,
    logLevel: "silent",
    mode: "production",
    plugins: [workspaceResolver, ...(framework === undefined ? [] : await frameworkPlugins[framework]())],
    resolve: framework === "svelte" ? { conditions: ["browser"] } : {},
    build: {
      write: false,
      minify: "esbuild",
      modulePreload: false,
      rolldownOptions: {
        input: entry,
        external: EXTERNALS,
        preserveEntrySignatures: "strict",
        output: { format: "es", minify: true },
      },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  const chunks = output.output.filter((item) => item.type === "chunk");
  const code = chunks.map((chunk) => chunk.code).join("\n");
  const again = await minify("bundle.js", code, { module: true });
  if (again.code.length < code.length * 0.9) {
    throw new Error(`size: ${entry} shrinks from ${code.length} to ${again.code.length} bytes when minified again; the build is not fully minified`);
  }
  const modules = chunks.flatMap((chunk) => Object.keys(chunk.modules ?? {})).map((id) => id.replaceAll("\\", "/"));
  return { bytes: gzipSync(Buffer.from(code), { level: 9 }).length, modules };
}

const included = (label) => only === undefined || label.includes(only);
const comparisons = new Map();

for (const [label, spec] of Object.entries(budget.comparisons ?? {})) {
  const neededBy = Object.entries(budget.subpathBudgets ?? {}).some(([name, entry]) => entry.beats === label && included(name));
  if (!included(label) && !neededBy) continue;
  const entry = join(root, spec.fixture);
  if (!existsSync(entry)) {
    problems.push(`${label}: comparison fixture "${spec.fixture}" does not exist`);
    continue;
  }
  const { bytes } = await measure(entry, spec.framework, dirname(entry));
  comparisons.set(label, bytes);
  report.push(`  cmp ${label.padEnd(26)} ${String(bytes).padStart(7)} bytes gz`);
}

const subpathEntries = Object.entries(budget.subpathBudgets ?? {}).filter(([label]) => included(label));
for (const [label, spec] of subpathEntries) {
  const pkgDir = join(root, "packages", spec.pkg);
  let entry;
  if (spec.fixture !== undefined) {
    entry = join(root, spec.fixture);
    if (!existsSync(entry)) {
      problems.push(`${label}: fixture "${spec.fixture}" does not exist`);
      continue;
    }
  } else {
    entry = exportTarget(pkgDir, spec.subpath);
    if (entry === undefined) {
      problems.push(`${label}: subpath "${spec.subpath}" missing from packages/${spec.pkg}/package.json`);
      continue;
    }
  }
  const framework = spec.pkg in frameworkPlugins ? spec.pkg : undefined;
  const { bytes, modules } = await measure(entry, framework, pkgDir);
  const rival = spec.beats === undefined ? "" : `  vs ${spec.beats} ${comparisons.get(spec.beats) ?? "?"}`;
  report.push(`  ${packed ? "pkg" : "sub"} ${label.padEnd(26)} ${String(bytes).padStart(7)} / ${String(spec.maxGzipBytes).padStart(7)} bytes gz${rival}`);

  if (bytes > spec.maxGzipBytes) {
    problems.push(`${label}: bundle ${bytes} bytes gzipped, over ${spec.maxGzipBytes} budget`);
  }
  if (spec.beats !== undefined) {
    const theirs = comparisons.get(spec.beats);
    if (!(spec.beats in (budget.comparisons ?? {}))) {
      problems.push(`${label}: beats "${spec.beats}", which is not a comparison in size-budget.json`);
    } else if (theirs !== undefined && bytes >= theirs) {
      problems.push(`${label}: engine parity, ${bytes} bytes gzipped is not smaller than ${spec.beats} at ${theirs}`);
    }
  }

  for (const adapter of ADAPTERS) {
    if (adapter === spec.pkg) continue;
    if (modules.some((id) => id.includes(`/packages/${adapter}/`))) {
      problems.push(`${label}: leaked cross-framework dependency from @bevelo/${adapter}`);
    }
  }
  for (const domain of spec.forbidDomains ?? []) {
    if (modules.some((id) => id.includes(`/packages/${domain}/`))) {
      problems.push(`${label}: leaked domain package @bevelo/${domain} into tree-shaken bundle`);
    }
  }
}

if (report.length > 0 && verbose) {
  console.log(report.join("\n"));
}
if (problems.length > 0) {
  console.error("Size budgets:");
  for (const problem of problems) {
    console.error("  - " + problem);
  }
  process.exit(1);
}
const beaten = subpathEntries.filter(([, spec]) => spec.beats !== undefined).length;
console.log(
  `size${packed ? " packed" : ""}: ${only === undefined && !packed ? Object.keys(budget.limitBytes ?? {}).length : 0} packages, ${subpathEntries.length} bundles within budget, ${beaten} smaller than the library they replace`,
);
