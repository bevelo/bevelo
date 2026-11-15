import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [svelte()],
  // Svelte ships a client and a server build behind one export; a test that
  // mounts components needs the client one, which the "browser" condition picks.
  resolve: { conditions: ["browser"] },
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
      // The .svelte files are the generated one-component wrappers; v8 cannot
      // turn their compiled output into a meaningful number, so the gate
      // measures the hand-written adapter (component.ts) that they all route
      // through. See coverage.json's note.
      include: ["src/**/*.ts"],
    },
  },
});
