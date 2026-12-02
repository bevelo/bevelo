#!/usr/bin/env node
// Bundles each fixture in ./size-fixtures with esbuild (minify, ESM, browser), gzips it at
// level 9 and prints the total plus the minified bytes each input module contributes.
//
//   node packages/dnd/scripts/measure-size.mjs            totals and per-module bytes
//   node packages/dnd/scripts/measure-size.mjs --json     totals as JSON

import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../../..");
const require = createRequire(join(repo, "node_modules/.pnpm/node_modules/esbuild/package.json"));
const esbuild = require("esbuild");

function exportsOf(pkg) {
  const dir = join(repo, "packages", pkg);
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  return { dir, exports: manifest.exports };
}

const workspace = {
  name: "bevelo-workspace",
  setup(build) {
    build.onResolve({ filter: /^@bevelo\// }, (args) => {
      const [, pkg, ...rest] = args.path.split("/");
      const { dir, exports } = exportsOf(pkg);
      const target = exports[rest.length === 0 ? "." : "./" + rest.join("/")];
      if (target === undefined) return { errors: [{ text: `no export ${args.path}` }] };
      return { path: join(dir, target) };
    });
  },
};

const fixtures = readdirSync(join(here, "size-fixtures"))
  .filter((file) => file.endsWith(".ts"))
  .sort();
const json = process.argv.includes("--json");
const totals = {};

for (const file of fixtures) {
  const result = await esbuild.build({
    entryPoints: [join(here, "size-fixtures", file)],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
    metafile: true,
    plugins: [workspace],
  });
  const code = result.outputFiles[0].contents;
  const gzip = gzipSync(code, { level: 9 }).length;
  const name = file.replace(/\.ts$/, "");
  totals[name] = { minified: code.length, gzip };
  if (json) continue;
  console.log(`${name.padEnd(8)} ${String(gzip).padStart(6)} B gzip  ${String(code.length).padStart(6)} B min`);
  const inputs = Object.values(result.metafile.outputs)[0].inputs;
  const rows = Object.entries(inputs)
    .map(([path, { bytesInOutput }]) => [relative(join(repo, "packages"), join(process.cwd(), path)), bytesInOutput])
    .filter(([, bytes]) => bytes > 0)
    .sort((a, b) => b[1] - a[1]);
  for (const [path, bytes] of rows) console.log(`    ${String(bytes).padStart(6)}  ${path}`);
}

if (json) console.log(JSON.stringify(totals, null, 2));
