import { defineConfig } from "vite-plus";

export default defineConfig({
  optimizeDeps: { exclude: ["@ui-kit/core", "@ui-kit/react", "@ui-kit/examples"] },
  server: { port: 5321, strictPort: true },
});
