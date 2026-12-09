import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  pack: {
    entry: [...new Set(Object.values(pkg.exports).map((e) => e.dev.slice(2)))],
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    target: "es2023",
    platform: "neutral",
    unbundle: true,
  },
  // Workspace imports resolve to TypeScript source through the "dev" export
  // condition, so tests never run against a stale dist build.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // The coverage gate measures the surface core's own unit suite owns: the
    // kernel, foundations, engines and interactions. Component primitives are
    // behaviour-tested through the framework adapters and DOM bindings through
    // the adapter and browser gates; counting those files here would measure
    // where coverage is collected rather than whether the tested core works. v8 counts src/ only: the test
    // tree is the instrument, not the subject.
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/bindings/**",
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
