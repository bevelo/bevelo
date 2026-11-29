import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // The coverage gate measures the surface core's own unit suite owns: the
    // kernel, foundations, engines and interactions. Component primitives are
    // behaviour-tested through the framework adapters, DOM bindings through the
    // adapter and browser gates, and legacy view components are the migration
    // seam; counting those files here would measure where coverage is collected
    // rather than whether the tested core works. v8 counts src/ only: the test
    // tree is the instrument, not the subject.
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/bindings/**",
        "src/components/**",
        "src/primitives/**",
      ],
      thresholds: {
        statements: 90,
        branches: 80,
        functions: 90,
        lines: 90,
      },
    },
  },
});
