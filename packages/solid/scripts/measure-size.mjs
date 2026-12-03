#!/usr/bin/env node
// Builds each fixture in ../size-fixtures the way scripts/check-size.mjs builds a fixture
// budget (vite-plugin-solid, minified ESM, solid-js external) and gzips it at level 9.
// Vite's ES library build keeps whitespace, so the same chunk is also minified fully by
// esbuild, the measure packages/dnd/scripts/measure-size.mjs reports for the engines.
//
//   node packages/solid/scripts/measure-size.mjs [fixture paths relative to size-fixtures/]

import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(pkgDir, "package.json"));
const { default: solid } = await import(require.resolve("vite-plugin-solid"));
const esbuild = createRequire(join(pkgDir, "../../node_modules/.pnpm/node_modules/esbuild/package.json"))("esbuild");

const fixtures = process.argv.length > 2
  ? process.argv.slice(2)
  : readdirSync(join(pkgDir, "size-fixtures")).filter((file) => file.endsWith(".tsx")).sort();

const gzip = (code) => gzipSync(Buffer.from(code), { level: 9 }).length;

for (const file of fixtures) {
  const result = await build({
    configFile: false,
    root: pkgDir,
    logLevel: "silent",
    plugins: [solid()],
    build: {
      write: false,
      minify: "esbuild",
      lib: { entry: join(pkgDir, "size-fixtures", file), formats: ["es"], fileName: "bundle" },
      rolldownOptions: { external: ["solid-js", "solid-js/web", "solid-js/store"] },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  const chunk = output.output.find((item) => item.type === "chunk");
  const full = await esbuild.transform(chunk.code, { minify: true, format: "esm", target: "es2022" });
  const packages = new Set(
    Object.keys(chunk.modules ?? {})
      .map((id) => /\/packages\/([^/]+)\//.exec(id.replaceAll("\\", "/"))?.[1])
      .filter(Boolean),
  );
  console.log(
    `${file.replace(/\.tsx?$/, "").padEnd(16)} check-size ${String(gzip(chunk.code)).padStart(6)} B gz  esbuild-min ${String(gzip(full.code)).padStart(6)} B gz  [${[...packages].sort().join(", ")}]`,
  );
}
