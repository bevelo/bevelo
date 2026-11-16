import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    coverage: { provider: "v8", reporter: ["text", "json-summary"], include: ["src/**/*.ts"] },
  },
});
