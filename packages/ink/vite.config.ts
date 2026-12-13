import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/live/index.ts", "src/pure/index.ts", "src/live/canvas2d.ts", "src/live/webgl.ts"],
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    target: "es2023",
    platform: "neutral",
  },
  resolve: { conditions: ["dev", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: ["src/live/**"],
    },
  },
});
