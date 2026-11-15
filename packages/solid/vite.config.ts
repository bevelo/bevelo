import solid from "vite-plugin-solid";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [solid()],
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.tsx"],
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
