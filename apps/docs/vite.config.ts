import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";
import { emitMdxModule } from "./src/lib/mdx-runtime";

/**
 * Makes an .mdx file a module: import it and the default export is the
 * compiled document, { frontmatter, blocks, headings } - the same shape the
 * guides already read, so no page has to change to use one.
 *
 * The transform is deliberately thin. The document is compiled by the same
 * compiler the app, the validator and the prerenderer use (lib/mdx.ts over
 * lib/mdx-runtime.ts), and the module emitted here keeps the document's own
 * relative imports as relative imports, so Vite's module graph - not a
 * path-guessing loader - resolves them. Nothing is added to package.json: the
 * plugin is this function and the two modules beside it.
 *
 * The ?raw path stays as it is. The guides read their text with an eager
 * ?raw glob and compile it in app code, and that path has no module graph, so
 * its content imports nothing; this plugin is the door for content that does.
 *
 * HMR: a .mdx file is watched by Vite already (it is imported, either as raw
 * text or as a module). On a change Vite invalidates the changed module and
 * walks its importers, and because the docs app has no React Fast Refresh
 * boundary the update ends in a page reload rather than an in-place re-render.
 * That is still no manual refresh; an in-place update would need the app's
 * content modules to accept the change, which is app code, not this plugin.
 */
function mdxModules(): Plugin {
  // Set by configResolved before any transform runs. Paths here are Vite's own
  // ids and root, which are forward-slash strings on every platform, so the two
  // string helpers below need no node:path import (this app's tsconfig has no
  // Node types).
  let root = "";
  return {
    name: "ui-kit-docs-mdx",
    // Before Vite's own .mdx handling (there is none) and before a plugin that
    // might read the file, so the text this sees is the authored text.
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    transform(code, id) {
      const queryAt = id.indexOf("?");
      const file = queryAt === -1 ? id : id.slice(0, queryAt);
      const query = queryAt === -1 ? "" : id.slice(queryAt);
      // ?raw and every other query keep their meaning: only a bare .mdx import
      // is a compiled module.
      if (!file.endsWith(".mdx") || query !== "") {
        return undefined;
      }
      const runtime = importSpecifier(dirOf(file), root + "/src/lib/mdx.ts");
      return { code: emitMdxModule(code, { file, runtime }), map: null };
    },
    handleHotUpdate(context) {
      if (!context.file.endsWith(".mdx")) {
        return undefined;
      }
      // Compile-on-evaluate means an edit has to reach the document, not a
      // cached block tree: invalidate the module this plugin emitted, then let
      // Vite update whoever imported it.
      for (const module of context.modules) {
        context.server.moduleGraph.invalidateModule(module);
      }
      return context.modules;
    },
  };
}

/** The directory part of a forward-slash path. */
function dirOf(file: string): string {
  const at = file.lastIndexOf("/");
  return at === -1 ? "" : file.slice(0, at);
}

/** A relative import specifier from one directory to one file, with "./". */
function importSpecifier(fromDir: string, file: string): string {
  const from = fromDir.split("/").filter((segment) => segment !== "");
  const to = file.split("/").filter((segment) => segment !== "");
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) {
    common += 1;
  }
  const up = from.length - common;
  const rest = to.slice(common).join("/");
  return (up === 0 ? "./" : "../".repeat(up)) + rest;
}

export default defineConfig(({ isPreview }) => ({
  // Assets are referenced relatively ("../assets/index-<hash>.js"), not from "/",
  // so dist/ can be served from a subdirectory as well as from a domain root.
  // The prerenderer (scripts/prerender-pages.mjs) depth-adjusts those URLs per
  // page and leaves the in-app links relative too; the client re-derives the
  // deployment base from the script's own URL at runtime (src/router.ts).
  base: "./",
  plugins: [mdxModules()],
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
