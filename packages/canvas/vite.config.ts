import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // jsdom because the paint path writes through a real CanvasRenderingContext2D;
    // the pure parts (ordering, change handling) do not care.
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    // What the gate covers. coverage.json holds the numbers and
    // scripts/coverage.mjs enforces them; this block only decides which files
    // the percentages are about.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
    },
  },
});
