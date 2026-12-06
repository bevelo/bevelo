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
  // Workspace imports resolve to TypeScript source through the "dev" export
  // condition, so tests never run against a stale dist build.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    setupFiles: ["test/setup.ts"],
    // The suite mounts many jsdom trees. Two workers keep the per-test budget
    // about the component instead of making mounts contend with each other.
    maxWorkers: 2,
    // What the gate covers. coverage.json holds the numbers and
    // scripts/coverage.mjs enforces them; this block only decides which files
    // the percentages are about, so a package cannot make its gate greener by
    // widening it in a config.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      // The wrappers are one file per component and the hand-written source of
      // truth for the other three adapters, so all of them count.
      include: ["src/**/*.ts", "src/**/*.tsx"],
    },
  },
});
