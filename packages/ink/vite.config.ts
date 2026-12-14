import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts"],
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
    // The pure modules run in node. The live modules are tested against a recording
    // 2D context, because jsdom has no canvas backend to paint into.
    environment: "node",
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
      // GPU backends need a real device. Embedded ribbon geometry is asset data, not logic.
      exclude: ["src/live/gpu.ts", "src/live/webgpu.ts", "src/live/backends/**", "src/live/vector-ribbons.ts"],
    },
  },
});
