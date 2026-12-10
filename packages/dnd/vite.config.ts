import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: [
      "src/index.ts",
      "src/pure/state.ts",
      "src/pure/lifecycle.ts",
      "src/pure/axis-overlap.ts",
      "src/pure/editor-blocks.ts",
      "src/pure/entities.ts",
      "src/live/monitor.ts",
      "src/pure/tree.ts",
      "src/pure/apply.ts",
      "src/pure/a11y.ts",
      "src/live/index.ts",
      "src/live/flip.ts",
      "src/live/animate-settle.ts",
      "src/pure/reorder.ts",
      "src/pure/spatial.ts",
      "src/pure/sensors.ts",
      "src/pure/gestures.ts",
    ],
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
    environment: "node",
    include: ["test/**/*.test.ts"],
    // What the gate covers. coverage.json holds the numbers and
    // scripts/coverage.mjs enforces them; this block only decides which files
    // the percentages are about, so a package cannot make its gate greener by
    // widening it in a config.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
      // Pure policy and geometry are unit-tested here. The live DOM binding is
      // exercised by the browser/example gates, where layout, input and frame
      // timing exist; counting it in this jsdom coverage denominator measures
      // the environment rather than the logic.
      exclude: ["src/live/**"],
    },
  },
});
