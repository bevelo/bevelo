import react from "@vitejs/plugin-react";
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
 * text or as a module), and an edit has to update the page rather than reload
 * it. Vite's own update path cannot get there: a raw module is plain text,
 * nothing accepts it, and propagation walks through the content module to the
 * page entry, which ends in a full reload. So this plugin does the propagating
 * itself: it suppresses Vite's update (`return []`) and sends the file's new
 * text as a custom event, which the app's boundary (src/hmr.ts) handles by
 * recompiling the content in place and re-rendering. A code change - the mdx
 * compiler, a scope component - is still a normal Vite update and still reloads.
 */

/**
 * The custom HMR event an edited .mdx file is announced with. The boundary
 * (src/hmr.ts) listens for it; both sides spell the string because this file is
 * Node config code and cannot import the app's modules.
 */
const CONTENT_EVENT = "ui-kit:content";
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
    async handleHotUpdate(context) {
      if (!context.file.endsWith(".mdx")) {
        return undefined;
      }
      let source: string;
      try {
        source = await context.read();
      } catch {
        // Deleted (or unreadable): the content list is what the glob was
        // transformed into, so only a fresh page can drop the document.
        context.server.ws.send({ type: "full-reload", path: "*" });
        return [];
      }
      // Invalidate the raw module with an HMR timestamp. Vite then serves the
      // .mdx import of any module it re-transforms with a ?t= of its own, which
      // is what lets the boundary re-import a page that compiles its source at
      // module load (pages/Authoring.tsx) and get the new text, not the copy the
      // browser already has.
      for (const module of context.modules) {
        context.server.moduleGraph.invalidateModule(module, new Set(), context.timestamp, true);
      }
      // The update itself is the text: the content modules compile in app code,
      // so no module in the graph is able to accept a new raw .mdx. Sending the
      // source also means the boundary does not have to fetch or import anything
      // for the common case (a guide).
      context.server.ws.send({
        type: "custom",
        event: CONTENT_EVENT,
        data: { file: context.file, source, timestamp: context.timestamp },
      });
      context.server.config.logger.info(
        "ui-kit docs: content update " + relativeTo(root, context.file),
        { timestamp: true },
      );
      // [] stops Vite from propagating: every path from a raw module ends at the
      // page entry, so Vite's answer would be a full reload instead of an update.
      return [];
    },
  };
}

/** A file's path relative to the project root, for the update log line. */
function relativeTo(root: string, file: string): string {
  return file.startsWith(root + "/") ? file.slice(root.length + 1) : file;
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
  // React first, because it is what makes an edit to a .tsx file an update
  // rather than a reload: @vitejs/plugin-react adds the React Refresh transform
  // and the runtime preamble, so a component's state (a typed search, an open
  // panel, a filter) survives the edit. Before it, the app had no refresh
  // boundary for code at all and every edit reloaded the page.
  //
  // The mdx plugin is unchanged and still owns content edits: it suppresses
  // Vite's propagation for a changed .mdx file and sends the new text to the
  // app's boundary (src/hmr.ts). The two do not overlap - one handles .tsx
  // modules, the other .mdx - and the browser check proves both still work
  // (e2e/tests/docs.spec.ts, "fast refresh").
  // The cast is cross-package plumbing, not a type gap: @vitejs/plugin-react is
  // typed against Vite's own Plugin, and vite-plus re-exports a structurally
  // identical type from its bundled core; TypeScript's comparison of the two
  // generic signatures hits its recursion limit, so the plugin is declared as the
  // type this config file uses.
  plugins: [react() as unknown as Plugin, mdxModules()],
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
