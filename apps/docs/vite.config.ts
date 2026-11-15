import { defineConfig } from "vite-plus";

export default defineConfig(({ isPreview }) => ({
  // Assets are referenced relatively ("../assets/index-<hash>.js"), not from "/",
  // so dist/ can be served from a subdirectory as well as from a domain root.
  // The prerenderer (scripts/prerender-pages.mjs) depth-adjusts those URLs per
  // page and leaves the in-app links relative too; the client re-derives the
  // deployment base from the script's own URL at runtime (src/router.ts).
  base: "./",
  optimizeDeps: { exclude: ["@ui-kit/core", "@ui-kit/react", "@ui-kit/examples"] },
  // Two host behaviours, one setting. In dev every path is the app, so a URL
  // like /components/button has to be answered with index.html: that is Vite's
  // "spa" fallback. In preview the pages already exist as files (the build wrote
  // one per route, plus its .html sibling), so the fallback is wrong there - it
  // would answer a route with the shell and a 404 with index.html. "mpa" serves
  // what is on disk, which is what a static host does.
  appType: isPreview ? "mpa" : "spa",
  server: { port: 5321, strictPort: true },
}));
