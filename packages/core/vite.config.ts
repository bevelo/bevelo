import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // The coverage gate. The unit suite is the only thing that exercises the
    // kernel's branches, so a change that leaves a path untested should fail a
    // command rather than a review. v8 counts src/ only: the test tree is the
    // instrument, not the subject. The thresholds sit a few points under the
    // measured numbers (about 93% statements, 86% branches, 95% functions, 93%
    // lines) so a normal edit does not fail on noise, while a whole module or a
    // branch family going untested does.
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      thresholds: {
        statements: 90,
        branches: 80,
        functions: 90,
        lines: 90,
      },
    },
  },
});
