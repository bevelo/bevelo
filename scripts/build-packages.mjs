#!/usr/bin/env node
// Builds all library packages to `dist/` (ESM + `.d.ts`): `vp pack` for the
// TypeScript packages, `svelte-package` for @bevelo/svelte.
//
// Usage:
//   node scripts/build-packages.mjs
//   node scripts/build-packages.mjs --filter runtime,dom,core

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vpBin = join(root, "node_modules", ".bin", process.platform === "win32" ? "vp.cmd" : "vp");

const BUILD_ORDER = [
  "runtime",
  "date",
  "date-fns",
  "icons",
  "dom",
  "virtual",
  "dnd",
  "motion",
  "canvas",
  "shortcuts",
  "testing",
  "core",
  "web",
  "vue",
  "react",
  "solid",
  "svelte",
];

/**
 * Svelte components ship as .svelte files a consumer's compiler builds, so the
 * svelte package goes through `svelte-package` (each .svelte with a generated
 * .svelte.d.ts, each .ts compiled to .js + .d.ts) instead of being bundled.
 */
function buildSvelte(pkgDir) {
  const bin = join(pkgDir, "node_modules", ".bin", process.platform === "win32" ? "svelte-package.cmd" : "svelte-package");
  rmSync(join(pkgDir, "dist"), { recursive: true, force: true });
  return spawnSync(bin, ["--input", "src", "--output", "dist", "--types"], { cwd: pkgDir, stdio: "inherit" });
}

const PEER_EXTERNALS = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "vue",
  "solid-js",
  "solid-js/web",
  "solid-js/store",
  "svelte",
  "date-fns",
];

function parseFilter() {
  const idx = process.argv.indexOf("--filter");
  if (idx === -1 || idx + 1 >= process.argv.length) {
    return null;
  }
  return new Set(
    process.argv[idx + 1]
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function collectEntries(manifest) {
  const out = new Set();
  for (const target of Object.values(manifest.exports ?? {})) {
    const file = typeof target === "string" ? target : target?.import;
    if (typeof file === "string" && /\.(ts|tsx)$/.test(file)) {
      out.add(file);
    }
  }
  return [...out];
}

function verifyPublishExports(pkgDir, pkgName, manifest) {
  const pubExports = manifest.publishConfig?.exports;
  if (pubExports === undefined) return;
  for (const [subpath, target] of Object.entries(pubExports)) {
    const files = typeof target === "string" ? [target] : [target?.import, target?.types].filter(Boolean);
    for (const rel of files) {
      if (!existsSync(join(pkgDir, rel))) {
        throw new Error(
          `@bevelo/${pkgName}: publishConfig.exports["${subpath}"] points to missing ${rel}`,
        );
      }
    }
  }
}

function main() {
  if (!existsSync(vpBin)) {
    throw new Error(`Missing ${vpBin} — run pnpm install first`);
  }
  const filter = parseFilter();
  const targets = filter === null ? BUILD_ORDER : BUILD_ORDER.filter((name) => filter.has(name));
  if (targets.length === 0) {
    throw new Error("No matching packages to build");
  }

  for (const pkgName of targets) {
    const pkgDir = join(root, "packages", pkgName);
    const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
    if (pkgName === "svelte") {
      console.log(`\n==> Building @bevelo/${pkgName} (svelte-package)`);
      const started = Date.now();
      const res = buildSvelte(pkgDir);
      if (res.error !== undefined) throw res.error;
      if (res.status !== 0) throw new Error(`svelte-package failed for @bevelo/${pkgName} (exit ${res.status})`);
      verifyPublishExports(pkgDir, pkgName, manifest);
      console.log(`<== Built @bevelo/${pkgName} in ${((Date.now() - started) / 1000).toFixed(2)}s`);
      continue;
    }
    const entries = collectEntries(manifest);
    if (entries.length === 0) {
      console.log(`build-packages: skipping ${pkgName} (no TS entrypoints)`);
      continue;
    }

    const args = [
      "pack",
      ...entries,
      "--dts",
      "--format",
      "esm",
      "--platform",
      "browser",
      "--out-dir",
      "dist",
      "--clean",
      ...(pkgName === "solid" ? ["--from-vite"] : ["--no-config"]),
      "--deps.never-bundle",
      "@bevelo/*",
    ];
    for (const ext of PEER_EXTERNALS) {
      args.push("--deps.never-bundle", ext);
    }

    console.log(`\n==> Building @bevelo/${pkgName} (${entries.length} entries)`);
    const started = Date.now();
    const res = spawnSync(vpBin, args, {
      cwd: pkgDir,
      stdio: "inherit",
    });
    if (res.error !== undefined) {
      throw res.error;
    }
    if (res.status !== 0) {
      throw new Error(`vp pack failed for @bevelo/${pkgName} (exit ${res.status})`);
    }
    verifyPublishExports(pkgDir, pkgName, manifest);
    const sec = ((Date.now() - started) / 1000).toFixed(2);
    console.log(`<== Built @bevelo/${pkgName} in ${sec}s`);
  }
}

try {
  main();
} catch (error) {
  console.error("build-packages:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
