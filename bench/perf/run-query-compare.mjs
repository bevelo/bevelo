#!/usr/bin/env node
// A/B query performance runner: @bevelo/query vs @tanstack/query-core on the
// same workloads, one production Node bundle, interleaved samples in one process.

import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite-plus";

const root = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(root, "../..");
const outDir = join(root, "dist-node");

const alias = [
  { find: /^@bevelo\/query\/core$/, replacement: resolve(repoRoot, "packages/query/src/pure/index.ts") },
  { find: /^@bevelo\/query\/(.+)$/, replacement: resolve(repoRoot, "packages/query/src/$1.ts") },
  { find: /^@bevelo\/query$/, replacement: resolve(repoRoot, "packages/query/src/live/index.ts") },
];

await build({
  configFile: false,
  root,
  logLevel: "warn",
  mode: "production",
  resolve: { alias },
  build: {
    ssr: join(root, "src", "query-compare.ts"),
    outDir,
    emptyOutDir: false,
    minify: "esbuild",
    target: "node22",
    rolldownOptions: { output: { format: "es", entryFileNames: "query-compare.mjs" } },
  },
  ssr: { noExternal: true },
});

const mod = await import(pathToFileURL(join(outDir, "query-compare.mjs")).href);
const rows = mod.runQueryComparison();
console.log("query comparison (ns/op, median of 15 samples after 2 warmups)");
console.log("case | bevelo | tanstack | bevelo/tanstack");
for (const row of rows) {
  const ratio = row.ours / row.tanstack;
  console.log(
    `${row.name} | ${row.ours} | ${row.tanstack} | ${ratio.toFixed(2)}x` +
      (row.oursChecksum === row.tanstackChecksum ? "" : ` | checksum ${row.oursChecksum}/${row.tanstackChecksum}`),
  );
}
