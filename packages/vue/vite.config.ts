import vue from "@vitejs/plugin-vue";
import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  pack: {
    entry: [...new Set(Object.values(pkg.exports).map((e) => e.dev.slice(2)))],
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    target: "es2023",
    platform: "neutral",
  },
  plugins: [vue()],
  // Workspace imports resolve to TypeScript source through the "dev" export
  // condition, so tests never run against a stale dist build.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    // What the gate covers. coverage.json holds the numbers and
    // scripts/coverage.mjs enforces them; this block only decides which files
    // the percentages are about, so a package cannot make its gate greener by
    // widening it in a config.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      // The hand-written adapter only. The other files under src are the
      // one-component wrappers scripts/generate-framework-adapters.mjs emits,
      // each an import and an export; a gate over them would measure how many
      // components the suite mounts, not whether the adapter works. See
      // coverage.json's note.
      include: [
        "src/index.ts",
        "src/headless.ts",
        "src/icon.ts",
        "src/table.ts",
        "src/tree-grid.ts",
        "src/trigger-menu.ts",
      ],
    },
  },
});
