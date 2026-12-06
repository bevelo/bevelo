import solid from "vite-plugin-solid";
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
    fromVite: true,
  },
  plugins: [solid()],
  // Workspace imports resolve to TypeScript source through the "dev" export
  // condition, so tests never run against a stale dist build.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.tsx"],
    // Solid's wrapper tests mount real jsdom trees; on a loaded machine a
    // handful take longer than the 5s default. The SSR fixture compile is
    // cached in beforeAll, so this budget is for mount/interaction work only.
    testTimeout: 30000,
    hookTimeout: 30000,
    // The suite has 58 jsdom files. Letting every file spawn a worker on an
    // 8-core machine makes individual mounts contend with each other; two
    // workers keep the per-test budget about the component, not the scheduler.
    maxWorkers: 2,
    // What the gate covers. coverage.json holds the numbers and
    // scripts/coverage.mjs enforces them; this block only decides which files
    // the percentages are about, so a package cannot make its gate greener by
    // widening it in a config.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      // The hand-written adapter only; the rest are generated one-component
      // wrappers. See coverage.json's note and the vue config.
      include: [
        "src/index.ts",
        "src/component.tsx",
        "src/icon.tsx",
        "src/table.tsx",
        "src/tree-grid.tsx",
        "src/trigger-menu.tsx",
      ],
    },
  },
});
