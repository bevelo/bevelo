import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import mdx from "fumadocs-mdx/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * What next.config.mjs used to say, said to Vite instead.
 *
 * Three things moved here rather than being dropped:
 *
 * - `turbopack.root` -> nothing. Vite's module graph follows the workspace
 *   packages through their own package.json exports (they ship TypeScript
 *   source), and the app is free to read files above its own root, so the
 *   monorepo needs no configuration.
 * - `transpilePackages` -> nothing. That list existed because Next compiles
 *   node_modules through its own loader; Vite compiles the linked workspace
 *   packages with the rest of the app by default, which is why they can stay
 *   TypeScript.
 * - `rewrites` (every page as Markdown at its own URL plus ".md") -> src/server.ts.
 *   A rewrite is a request-level concern and TanStack Start's server entry is
 *   where request-level concerns live.
 *
 * fumadocs-mdx/vite replaces fumadocs-mdx/next: the same MDX compiler, run as a
 * Vite plugin, with the macro API (defineDocs in src/lib/source.ts) transformed
 * in place so the content module reads the same way it did under Next.
 *
 * Tailwind v4 came through postcss.config.mjs under Next; Vite has a first-party
 * plugin for the same engine, so the postcss config file is gone and the
 * pipeline is a plugin instead.
 */
export default defineConfig({
  // 5320 is the playground, 5321 docs-next; this is the third surface.
  server: { port: 5322, strictPort: true },
  plugins: [
    // Before anything that reads .mdx: the macro transform has to see the
    // authored source, and the collection loader has to own the .mdx modules.
    mdx(),
    tailwindcss(),
    // Owns the router (routes directory, route tree, entries) and the SSR build.
    // @tanstack/router-plugin is not added separately: tanstackStart() embeds it
    // and passes it the options it needs, so adding it again would generate the
    // route tree twice.
    tanstackStart(),
    react(),
  ],
  resolve: {
    // The app's own "@/..." imports. Vite does not read tsconfig paths, and one
    // alias is cheaper than a plugin that has to parse the config to find the
    // same string.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // The kit ships TypeScript source through workspace links; pre-bundling it in
  // dev would freeze those modules behind a cache. The playground excludes them
  // for the same reason.
  optimizeDeps: { exclude: ["@ui-kit/core", "@ui-kit/react", "@ui-kit/examples"] },
});
