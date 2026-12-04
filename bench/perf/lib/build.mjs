// Production builds for the benchmark: the fixture app as an app ships (Vite, minified,
// `import.meta.env.PROD`, React's production build), and the micro-benchmarks as one Node
// module, so the engines run the code a consumer bundles rather than TypeScript sources.

import { minify } from "vite-plus";
import { build } from "vite-plus";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Builds the fixture app into `<root>/dist`; throws when the output is not minified. */
export async function buildApp(root, { minify: minified = true, outDir = join(root, "dist") } = {}) {
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    mode: "production",
    plugins: [react()],
    build: { outDir, emptyOutDir: true, minify: minified ? "esbuild" : false, target: "es2022", modulePreload: false },
  });
  if (!minified) return;
  const assets = join(outDir, "assets");
  for (const file of readdirSync(assets).filter((name) => name.endsWith(".js"))) {
    const code = readFileSync(join(assets, file), "utf8");
    const again = await minify(file, code, { module: true });
    if (again.code.length < code.length * 0.9) throw new Error(`perf: ${file} is not minified (${code.length} -> ${again.code.length} bytes)`);
  }
}

/** Builds src/micro.ts into `<root>/dist-node/micro.mjs` for Node. */
export async function buildMicro(root) {
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    mode: "production",
    build: {
      ssr: join(root, "src", "micro.ts"),
      outDir: join(root, "dist-node"),
      emptyOutDir: true,
      minify: "esbuild",
      target: "node22",
      rolldownOptions: { output: { format: "es", entryFileNames: "micro.mjs" } },
    },
    ssr: { noExternal: true },
  });
  return join(root, "dist-node", "micro.mjs");
}
