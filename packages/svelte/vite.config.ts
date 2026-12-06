import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [svelte()],
  // Svelte ships a client and a server build behind one export; a test that
  // mounts components needs the client one, which the "browser" condition picks.
  // Workspace imports resolve to TypeScript source through the "dev" condition.
  resolve: { conditions: ["dev", "browser"] },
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
      // v8 cannot turn compiled .svelte output into a meaningful number, so
      // the gate measures the TypeScript modules the components route through
      // (headless.svelte.ts and friends). See coverage.json's note.
      include: ["src/**/*.ts"],
    },
  },
});
