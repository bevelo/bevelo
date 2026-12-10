import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";
import solid from "vite-plugin-solid";

import { ssrFixtures } from "./ssr-plugin";

const here = path.dirname(fileURLToPath(import.meta.url));
const docsRequire = createRequire(path.resolve(here, "../docs/package.json"));

// The harness mounts the same examples in four frameworks, so the app compiles
// four of them. Solid and React both compile .tsx, so each plugin is given the
// files it owns instead of both claiming every .tsx: a fixture's solid.tsx, the
// @bevelo/solid source, and the examples' solid ports.
const solidFiles = [
  "**/fixtures/*/solid.tsx",
  "**/packages/solid/**",
  "**/examples/components/*/solid/**",
  "**/playground/src/board/solid.tsx",
  "**/playground/src/board/list-solid.tsx",
  "**/playground/src/e2e/*/solid.tsx",
];

export default defineConfig({
  plugins: [
    // The cast is cross-package plumbing, not a type gap: the framework plugins
    // are typed against Vite's own Plugin, and vite-plus re-exports a
    // structurally identical type from its bundled core.
    tailwind() as unknown as Plugin,
    react({ exclude: solidFiles }) as unknown as Plugin,
    vue() as unknown as Plugin,
    svelte() as unknown as Plugin,
    solid({ include: solidFiles }) as unknown as Plugin,
    // The server-rendered half: /__ssr answers with a fixture's server HTML, which
    // a page launched with ?ssr hydrates.
    ssrFixtures() as unknown as Plugin,
  ],
  resolve: {
    // One copy of each framework runtime, whichever package's node_modules the
    // importer would otherwise resolve from: an example's .vue file lives under
    // examples/ while @bevelo/vue's source lives under packages/vue/, and two
    // copies of Vue - or Svelte, or Solid - break each other's internals.
    dedupe: ["vue", "svelte", "solid-js", "react", "react-dom"],
    // Workspace packages resolve to their TypeScript source through the "dev"
    // export condition.
    conditions: ["dev", ...defaultClientConditions],
    alias: {
      "lucide-react": path.dirname(docsRequire.resolve("lucide-react/package.json")),
      "@bevelo/date": path.resolve(here, "../../packages/date/src/index.ts"),
    },
  },
  ssr: {
    // Workspace packages resolve to TypeScript source through the dev condition.
    // Keep them in Vite's SSR module graph instead of externalizing them to Node:
    // Node executes the source but does not apply bundler extension resolution.
    noExternal: [/^@bevelo\//],
    resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] },
  },
  // Workspace packages ship TypeScript source; pre-bundling them would freeze a
  // stale copy into the dev server's cache.
  optimizeDeps: {
    // vite-plus resolves deps with NODE_ENV=production, so react's
    // jsx-dev-runtime shim picks its stub entry (jsxDEV is undefined there)
    // and every React fixture crashes. Pin the define to development, the way
    // a classic Vite dev server bundles its deps.
    rolldownOptions: {
      transform: {
        define: { "process.env.NODE_ENV": '"development"' },
      },
    },
    exclude: [
      "@bevelo/core",
      "@bevelo/examples",
      "@bevelo/react",
      "@bevelo/solid",
      "@bevelo/svelte",
      "@bevelo/vue",
    ],
  },
  server: { port: 5320, strictPort: true },
});
