import { defineConfig } from "vite-plus";

export default defineConfig({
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
      // truth for the other three adapters, so all of them count. The compat
      // bridges are a migration surface with dedicated parity coverage; keeping
      // them in this unit-coverage denominator would measure the legacy seam,
      // not the adapter contract.
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: ["src/compat*.ts", "src/compat*.tsx"],
    },
  },
});
