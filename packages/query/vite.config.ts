import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: [
      "src/live/index.ts",
      "src/pure/index.ts",
      "src/live/persist.ts",
      "src/live/broadcast.ts",
      "src/live/query.ts",
      "src/live/infinite.ts",
      "src/live/mutations.ts",
      "src/live/queries.ts",
      "src/live/stream.ts",
      "src/live/cache.ts",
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
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
    },
  },
});
