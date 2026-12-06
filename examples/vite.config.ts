import { defaultClientConditions, defineConfig } from "vite-plus";

// The examples are React components, so their suite is jsdom: what it can prove is that every
// experiment mounts, renders its own root and tears down — not that a drag feels right (a
// jsdom test cannot judge that, and pretending otherwise produces a suite nobody can read).
export default defineConfig({
  // Workspace packages resolve to their TypeScript source through the "dev" export condition.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  test: {
    environment: "jsdom",
    include: ["*.test.tsx"],
  },
});
