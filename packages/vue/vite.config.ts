import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [vue()],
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
        "src/component.ts",
        "src/use-component.ts",
        "src/icon.ts",
        "src/table.ts",
        "src/tree-grid.ts",
        "src/trigger-menu.ts",
      ],
    },
  },
});
