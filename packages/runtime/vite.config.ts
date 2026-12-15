import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: [
      "src/index.ts",
      "src/pure/geometry.ts",
      "src/pure/store.ts",
      "src/pure/equal.ts",
      "src/events.ts",
      "src/scroll.ts",
    ],
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    target: "es2023",
    platform: "neutral",
  },
  // Workspace imports resolve to TypeScript source through the "dev" export
  // condition, so tests never run against a stale dist build.
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    coverage: { provider: "v8", reporter: ["text", "json-summary"], include: ["src/**/*.ts"] },
  },
});
