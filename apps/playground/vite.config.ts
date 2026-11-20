import { createRequire } from "node:module";
import path from "node:path";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";
import solid from "vite-plugin-solid";

import { ssrFixtures } from "./ssr-plugin";

// The harness mounts the same examples in four frameworks, so the app compiles
// four of them. Solid and React both compile .tsx, so each plugin is given the
// files it owns instead of both claiming every .tsx: a fixture's solid.tsx, the
// @ui-kit/solid source, and the examples' solid ports.
const solidFiles = [
  "**/fixtures/*/solid.tsx",
  "**/packages/solid/**",
  "**/examples/components/*/solid/**",
];

// vite-plus's dep optimizer resolves the NODE_ENV conditional inside
// react/jsx-dev-runtime to the production entry, whose jsxDEV export is a stub
// and crashes every React fixture. Alias the specifier to the dev entry itself.
const require = createRequire(import.meta.url);
const jsxDevRuntime = path.join(
  path.dirname(require.resolve("react/package.json")),
  "cjs",
  "react-jsx-dev-runtime.development.js",
);

export default defineConfig({
  plugins: [
    // The cast is cross-package plumbing, not a type gap: the framework plugins
    // are typed against Vite's own Plugin, and vite-plus re-exports a
    // structurally identical type from its bundled core.
    react({ exclude: solidFiles }) as unknown as Plugin,
    vue() as unknown as Plugin,
    svelte() as unknown as Plugin,
    solid({ include: solidFiles }) as unknown as Plugin,
    // The server-rendered half: /__ssr answers with a fixture's server HTML, which
    // a page launched with ?ssr hydrates.
    ssrFixtures() as unknown as Plugin,
  ],
  resolve: {
    alias: { "react/jsx-dev-runtime": jsxDevRuntime },
    // One copy of each framework runtime, whichever package's node_modules the
    // importer would otherwise resolve from: an example's .vue file lives under
    // examples/ while @ui-kit/vue's source lives under packages/vue/, and two
    // copies of Vue - or Svelte, or Solid - break each other's internals.
    dedupe: ["vue", "svelte", "solid-js", "react", "react-dom"],
  },
  // Workspace packages ship TypeScript source; pre-bundling them would freeze a
  // stale copy into the dev server's cache.
  optimizeDeps: {
    exclude: [
      "@ui-kit/core",
      "@ui-kit/examples",
      "@ui-kit/react",
      "@ui-kit/solid",
      "@ui-kit/svelte",
      "@ui-kit/vue",
    ],
  },
  server: { port: 5320, strictPort: true },
});
