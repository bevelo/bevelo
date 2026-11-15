import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
  },
});
