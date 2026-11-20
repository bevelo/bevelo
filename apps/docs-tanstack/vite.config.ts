import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import mdx from "fumadocs-mdx/vite";
import react from "@vitejs/plugin-react";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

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
  // 5320 is the playground; the docs site has 5322, and 5321 was the Next app
  // this one replaced.
  server: { port: 5322, strictPort: true },
  plugins: [
    // Before anything that reads .mdx: the macro transform has to see the
    // authored source, and the collection loader has to own the .mdx modules.
    mdx(),
    // The docs' live examples are prebuilt bundles under public/examples. A
    // dynamic import() of one reaches vite's transform middleware with an
    // "?import" query, and vite refuses to serve /public files as modules —
    // "can only be referenced via HTML tags". This middleware answers those
    // requests from disk first, so dev serves the same bytes the build copies.
    serveBuiltExamples(),
    tailwindcss(),
    // Owns the router (routes directory, route tree, entries) and the SSR build.
    // @tanstack/router-plugin is not added separately: tanstackStart() embeds it
    // and passes it the options it needs, so adding it again would generate the
    // route tree twice.
    tanstackStart({
      // Prerendering is off, and this is the one place the port is not at parity.
      //
      // Next wrote every route to static HTML at build time (generateStaticParams
      // plus static rendering). The equivalent here is the plugin's crawler -
      // prerender: { enabled: true, crawlLinks: true } - and it is the wrong
      // switch for this app as it stands: the crawl starts its own server on an
      // ephemeral port, and in this environment that server never accepted a
      // connection (UND_ERR_CONNECT_TIMEOUT on the first page), so the build
      // failed rather than producing a half-written dist. The routes render on
      // demand instead: identical HTML, rendered per request. Turning the crawl
      // back on is a one-line change once that server starts reliably.
      //
      // Next had no sitemap either, so none is written.
      sitemap: { enabled: false },
    }),
    react(),
  ],
  resolve: {
    // The app's own "@/..." imports. Vite does not read tsconfig paths, and one
    // alias is cheaper than a plugin that has to parse the config to find the
    // same string.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    // One React, for the workspace packages too.
    //
    // @ui-kit/examples renders every example this app mounts, and its package.json
    // pins React 19.1.1 while fumadocs 16.19 needs useEffectEvent (React 19.2+:
    // its TOC hooks import it). pnpm gives a package that pins a version its own
    // copy, so without this line the examples would render through a second React
    // and every hook call in them would throw. dedupe resolves every "react"
    // import in the graph - workspace source included - from this app.
    dedupe: ["react", "react-dom"],
  },
  // The kit ships TypeScript source through workspace links; pre-bundling it in
  // dev would freeze those modules behind a cache. The playground excludes them
  // for the same reason.
  optimizeDeps: { exclude: ["@ui-kit/core", "@ui-kit/react", "@ui-kit/examples"] },
});

const exampleTypes: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function serveBuiltExamples(): Plugin {
  const root = fileURLToPath(new URL("./public/examples", import.meta.url));
  return {
    name: "serve-built-examples",
    configureServer(server) {
      server.middlewares.use("/examples", (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
          next();
          return;
        }
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        const file = normalize(join(root, pathname));
        if (!file.startsWith(root)) {
          next();
          return;
        }
        stat(file)
          .then((info) => {
            if (!info.isFile()) {
              next();
              return;
            }
            const type = exampleTypes[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream";
            res.setHeader("Content-Type", type);
            res.setHeader("Content-Length", info.size);
            res.setHeader("Cache-Control", "no-cache");
            if (req.method === "HEAD") {
              res.end();
              return;
            }
            createReadStream(file).pipe(res);
          })
          .catch(() => next());
      });
    },
  };
}
