import { defineConfig } from "vite-plus";

export default defineConfig({
  optimizeDeps: { exclude: ["@ui-next/core", "@ui-next/react", "@ui-next/examples"] },
  server: { port: 5320, strictPort: true },
});
