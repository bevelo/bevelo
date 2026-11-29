import { defineConfig } from "vite-plus";

export default defineConfig({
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
      exclude: ["src/live/**", "src/dom.ts"],
    },
  },
});
