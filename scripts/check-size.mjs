#!/usr/bin/env node
// Size & tree-shaking budgets across packages and critical consumer subpaths.
//
// Two checks run together:
// 1. Source ceilings (`limitBytes`) catch unreviewed duplication per package.
// 2. Tree-shaken subpath bundles (`subpathBudgets`) build isolated consumer
//    entrypoints across @bevelo/core and all five framework adapters with
//    externalized peer runtimes, asserting both minified+gzipped byte ceilings
//    and zero cross-framework / unrelated-domain dependency leakage.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";
import react from "@vitejs/plugin-react";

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

const subpathEntries = Object.entries(budget.subpathBudgets ?? {});
if (subpathEntries.length > 0) {
  const pkgRequire = (pkg) => createRequire(join(root, "packages", pkg, "package.json"));
  const { default: solid } = await import(pkgRequire("solid").resolve("vite-plugin-solid"));
  const { default: vue } = await import(pkgRequire("vue").resolve("@vitejs/plugin-vue"));
  const { svelte } = await import(pkgRequire("svelte").resolve("@sveltejs/vite-plugin-svelte"));

  const ADAPTERS = ["react", "vue", "solid", "svelte", "web"];
  const EXTERNALS = [
    "react",
    "react-dom",
    "react/jsx-runtime",
    "react-dom/client",
    "vue",
    "solid-js",
    "solid-js/web",
    "solid-js/store",
    "svelte",
    /^svelte\//,
  ];
  const tempWork = mkdtempSync(join(tmpdir(), "bevelo-size-budget-"));

  try {
    for (const [label, spec] of subpathEntries) {
      const pkgDir = join(root, "packages", spec.pkg);
      const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
      const exp = manifest.exports?.[spec.subpath];
      if (exp === undefined) {
        problems.push(`${label}: subpath "${spec.subpath}" missing from packages/${spec.pkg}/package.json`);
        continue;
      }
      const targetFile = join(pkgDir, typeof exp === "string" ? exp : exp.import ?? exp.default);
      let entry = targetFile;
      let plugins = [];
      let resolve = {};

      if (spec.pkg === "react") {
        plugins = [react()];
      } else if (spec.pkg === "vue") {
        plugins = [vue()];
      } else if (spec.pkg === "solid") {
        plugins = [solid()];
      } else if (spec.pkg === "svelte") {
        plugins = [svelte()];
        resolve = { conditions: ["browser"] };
        entry = join(tempWork, `${label.replaceAll("/", "_")}.ts`);
        writeFileSync(entry, `export { default } from ${JSON.stringify(targetFile)};\n`);
      }

      const result = await build({
        configFile: false,
        root: pkgDir,
        logLevel: "silent",
        plugins,
        resolve,
        build: {
          write: false,
          minify: "esbuild",
          lib: { entry, formats: ["es"], fileName: "bundle" },
          rolldownOptions: { external: EXTERNALS },
        },
      });
      const output = Array.isArray(result) ? result[0] : result;
      const chunk = output.output.find((item) => item.type === "chunk");
      const bytes = gzipSync(Buffer.from(chunk.code), { level: 9 }).length;
      report.push(
        `  sub ${label.padEnd(14)} ${String(bytes).padStart(7)} / ${String(spec.maxGzipBytes).padStart(7)} bytes gz (tree-shaken)`,
      );

      if (bytes > spec.maxGzipBytes) {
        problems.push(`${label}: tree-shaken bundle ${bytes} bytes gzipped, over ${spec.maxGzipBytes} budget`);
      }

      const modules = Object.keys(chunk.modules ?? {}).map((id) => id.replaceAll("\\", "/"));
      for (const adapter of ADAPTERS) {
        if (adapter === spec.pkg) continue;
        const marker = `/packages/${adapter}/`;
        if (modules.some((id) => id.includes(marker))) {
          problems.push(`${label}: leaked cross-framework dependency from @bevelo/${adapter}`);
        }
      }
      for (const domain of spec.forbidDomains ?? []) {
        const marker = `/packages/${domain}/`;
        if (modules.some((id) => id.includes(marker))) {
          problems.push(`${label}: leaked domain package @bevelo/${domain} into tree-shaken bundle`);
        }
      }
    }
  } finally {
    rmSync(tempWork, { recursive: true, force: true });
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
console.log(`size: ${Object.keys(budget.limitBytes ?? {}).length} packages & ${subpathEntries.length} tree-shaken subpaths within budget`);
