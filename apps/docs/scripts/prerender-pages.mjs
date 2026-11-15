#!/usr/bin/env node
/**
 * Prerenders every docs route to its own HTML file.
 *
 * The docs are a client-rendered SPA: the markup only exists after JavaScript
 * runs, so a crawler, a link preview, a reader with JS disabled and a plain
 * curl all get an empty shell. The reference site's docs are statically
 * generated - each URL has its HTML - and this file is that part of the port:
 * stand up a DOM in Node, mount the real App at each route, serialise the whole
 * document, and write dist/<route>/index.html.
 *
 * Two things are deliberate.
 *
 *  1. This is not hydration, and the app is not modified to allow it beyond
 *     reading its route from a global (router.ts's ROUTE_GLOBAL). The
 *     components create their own DOM on mount (the React adapter renders an
 *     empty container and the instance patches its own element in a layout
 *     effect), so the browser cannot adopt this markup as its own: on load, the
 *     client creates the tree again and React replaces #root's children. The
 *     static HTML is what the page says before JS runs; the client render is
 *     what it does after. Keeping them two independent renders is why nothing
 *     here has to match the browser's output attribute for attribute.
 *  2. The route list is not written down twice. main.tsx exports siteRoutes,
 *     built from the same registries the pages render from (components, guides,
 *     reference pages), and this script only enumerates that.
 *
 * Modes:
 *   node scripts/prerender-pages.mjs           # after 'vp build': write the pages
 *   node scripts/prerender-pages.mjs --check   # serve dist and assert every page
 *   node scripts/prerender-pages.mjs --serve   # serve dist for a browser
 *
 * The module hooks below are the offline stand-in for Vite's transforms: the app
 * is plain TypeScript and TSX plus three Vite-only constructs (CSS imports,
 * ?raw imports and import.meta.glob). Node strips types by itself but cannot
 * transform JSX, so .ts/.tsx are transpiled with the workspace's own TypeScript
 * (the same approach as examples/scripts/prerender.mjs), and the three Vite
 * behaviours are implemented here - nothing is written to disk for that.
 */

import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const docsRoot = resolve(here, "..");
// The build output can be pointed elsewhere (UI_KIT_DOCS_DIST), so a copy of a
// build can be served and checked without another process rebuilding dist/ under
// it - which is what several builds of this app in one checkout would do.
const distDir =
  process.env.UI_KIT_DOCS_DIST === undefined
    ? join(docsRoot, "dist")
    : resolve(process.env.UI_KIT_DOCS_DIST);
const entryFile = join(docsRoot, "src", "main.tsx");
const indexFile = join(distDir, "index.html");
const notFoundFile = join(distDir, "404.html");

// ---------------------------------------------------------------------------
// Vite's transforms, implemented for this process only
// ---------------------------------------------------------------------------

const RESOLVE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".css"];

/** The file a relative specifier would name if Node allowed the omissions TS does. */
function candidatesFor(baseDir, specifier) {
  const absolute = resolve(baseDir, specifier);
  const found = [];
  if (extname(absolute)) {
    found.push(absolute);
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    found.push(absolute + suffix);
    found.push(join(absolute, "index" + suffix));
  }
  return found;
}

const transpileOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  isolatedModules: true,
  sourceMap: false,
  inlineSourceMap: false,
};

/** A file URL without its query (?raw) and fragment. */
function fileFromUrl(url) {
  const parsed = new URL(url);
  parsed.search = "";
  parsed.hash = "";
  return fileURLToPath(parsed);
}

/** One glob segment (no "/") against one path segment, "*" matching any run. */
function matchesSegment(pattern, segment) {
  let p = 0;
  let s = 0;
  let star = -1;
  let mark = 0;
  while (s < segment.length) {
    if (p < pattern.length && pattern[p] === segment[s]) {
      p += 1;
      s += 1;
    } else if (p < pattern.length && pattern[p] === "*") {
      star = p;
      mark = s;
      p += 1;
    } else if (star !== -1) {
      p = star + 1;
      mark += 1;
      s = mark;
    } else {
      return false;
    }
  }
  while (p < pattern.length && pattern[p] === "*") {
    p += 1;
  }
  return p === pattern.length;
}

/** Whether a relative path matches a relative glob pattern segment by segment. */
function matchesGlob(patternSegments, pathSegments) {
  let p = 0;
  let s = 0;
  while (p < patternSegments.length && s < pathSegments.length) {
    if (patternSegments[p] === "**") {
      // Match any number of segments, including none.
      if (p === patternSegments.length - 1) {
        return true;
      }
      for (let skip = s; skip <= pathSegments.length; skip += 1) {
        if (matchesGlob(patternSegments.slice(p + 1), pathSegments.slice(skip))) {
          return true;
        }
      }
      return false;
    }
    if (!matchesSegment(patternSegments[p], pathSegments[s])) {
      return false;
    }
    p += 1;
    s += 1;
  }
  return p === patternSegments.length && s === pathSegments.length;
}

/** Every file under dir, as absolute paths. */
function filesUnder(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) {
      continue;
    }
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      filesUnder(path, out);
    } else {
      out.push(path);
    }
  }
  return out;
}

/**
 * Vite's import.meta.glob(pattern, { query: "?raw", import: "default", eager:
 * true }), which is what the app uses it for: the text of files that exist at
 * build time (example sources, package manifests, CHANGELOG.md, tokens.css).
 * Patterns are relative to the importing module, as in Vite, and the keys keep
 * that spelling because the app indexes them by it.
 */
function viteGlob(moduleUrl, patterns, options = {}) {
  if (options.query !== "?raw" || options.import !== "default" || options.eager !== true) {
    throw new Error("prerender-pages: only eager ?raw import.meta.glob calls are supported");
  }
  const moduleDir = dirname(fileFromUrl(moduleUrl));
  const list = Array.isArray(patterns) ? patterns : [patterns];
  const result = {};
  for (const pattern of list) {
    if (typeof pattern !== "string") {
      throw new Error("prerender-pages: import.meta.glob patterns must be strings");
    }
    const patternSegments = pattern.split("/").filter((segment) => segment !== "" && segment !== ".");
    const wildcardAt = patternSegments.findIndex((segment) => segment.includes("*"));
    if (wildcardAt === -1) {
      const absolute = resolve(moduleDir, pattern);
      if (existsSync(absolute)) {
        result[pattern] = readFileSync(absolute, "utf8");
      }
      continue;
    }
    // Walk from the deepest literal directory the pattern names, then match.
    const literal = patternSegments.slice(0, wildcardAt);
    const startDir = resolve(moduleDir, ...literal);
    if (!existsSync(startDir)) {
      continue;
    }
    const keys = [];
    for (const file of filesUnder(startDir, [])) {
      const rel = relative(moduleDir, file).split("/").join("/");
      const relSegments = rel.split("/");
      if (matchesGlob(patternSegments, relSegments)) {
        keys.push([rel, file]);
      }
    }
    keys.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const [key, file] of keys) {
      const spelled = pattern.startsWith("./") && !key.startsWith(".") ? "./" + key : key;
      result[spelled] = readFileSync(file, "utf8");
    }
  }
  return result;
}

// The transform target for import.meta.glob. It is a global because the
// rewritten module calls it with its own import.meta.url: no import cycle, no
// extra file, and the call site keeps Vite's signature.
globalThis.__viteGlob = viteGlob;

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      // Only the relative, extensionless imports the app actually uses.
      if (!specifier.startsWith(".") || context.parentURL === undefined) {
        throw error;
      }
      const baseDir = dirname(fileFromUrl(context.parentURL));
      for (const candidate of candidatesFor(baseDir, specifier)) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    // A raw import: the file's text as a module's default export.
    if (url.includes("?raw")) {
      const source = readFileSync(fileFromUrl(url), "utf8");
      return { format: "module", source: "export default " + JSON.stringify(source) + ";", shortCircuit: true };
    }
    // Stylesheets are a browser concern. The build already inlines them into the
    // document's <link>; Node only has to not choke on the import.
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    // JSON without the import attribute Node requires; the value is still JSON.
    if (url.endsWith(".json")) {
      return { format: "module", source: "export default " + readFileSync(fileFromUrl(url), "utf8") + ";", shortCircuit: true };
    }
    if (!url.endsWith(".ts") && !url.endsWith(".tsx")) {
      return nextLoad(url, context);
    }
    const fileName = fileFromUrl(url);
    const source = readFileSync(fileName, "utf8");
    const output = ts.transpileModule(source, { fileName, compilerOptions: transpileOptions });
    // import.meta.glob is a Vite transform; with the types stripped the call is
    // literal, so it is rewritten to the function above, keeping the arguments.
    const transformed = output.outputText.split("import.meta.glob(").join("globalThis.__viteGlob(import.meta.url, ");
    return { format: "module", source: transformed, shortCircuit: true };
  },
});

// ---------------------------------------------------------------------------
// The DOM the docs believe they are in
// ---------------------------------------------------------------------------

/** Installs jsdom's window on globalThis, before React or the app is imported. */
function installDom(html) {
  const dom = new JSDOM(html, { url: "http://localhost/", pretendToBeVisual: true });
  const { window } = dom;

  // jsdom has no layout, so scrolling is a no-op rather than "Not implemented".
  window.scrollTo = () => {};
  window.Element.prototype.scrollIntoView = () => {};
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });

  class ObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }

  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    location: window.location,
    history: window.history,
    HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLDialogElement: window.HTMLDialogElement,
    Element: window.Element,
    Node: window.Node,
    Text: window.Text,
    Comment: window.Comment,
    DocumentFragment: window.DocumentFragment,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent ?? window.MouseEvent,
    FocusEvent: window.FocusEvent,
    InputEvent: window.InputEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: (callback) => window.setTimeout(() => callback(Date.now()), 16),
    cancelAnimationFrame: (handle) => window.clearTimeout(handle),
    matchMedia: window.matchMedia,
    ResizeObserver: ObserverStub,
    IntersectionObserver: ObserverStub,
    MutationObserver: window.MutationObserver,
    localStorage: window.localStorage,
    DOMRect: window.DOMRect,
    IS_REACT_ACT_ENVIRONMENT: true,
  };

  for (const [name, value] of Object.entries(globals)) {
    if (value === undefined) {
      continue;
    }
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  // Every DOM interface the kit can test with instanceof, as jsdom's own objects.
  for (const name of Object.getOwnPropertyNames(window)) {
    if (!/^(HTML|SVG|DOM|CSS)[A-Za-z]*$/.test(name) && !name.endsWith("Event")) {
      continue;
    }
    if (Object.hasOwn(globalThis, name)) {
      continue;
    }
    const value = window[name];
    if (typeof value !== "function") {
      continue;
    }
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  return window;
}

// ---------------------------------------------------------------------------
// Writing the pages
// ---------------------------------------------------------------------------

/** dist/<route>/index.html, or dist/index.html for the overview. */
function outputFileFor(route) {
  if (route === "/") {
    return indexFile;
  }
  return join(distDir, ...route.split("/").filter((segment) => segment !== ""), "index.html");
}

/**
 * dist/<route>.html, the same page for a host that does not redirect a
 * directory URL.
 *
 * A real static host answers /components/button by redirecting to
 * /components/button/ (the only spelling relative URLs resolve against). Not
 * every host does: `vp preview`, sirv and most one-line static servers fall back
 * to index.html for an unknown file, so /components/button would serve the empty
 * shell instead of the page. Writing the file the server is actually looking for
 * makes both host behaviours correct, and the page is the same bytes either way.
 */
function siblingFileFor(route) {
  if (route === "/") {
    return undefined;
  }
  return join(distDir, ...route.split("/").filter((segment) => segment !== "")) + ".html";
}

/** How many directories deep a route's file sits: "/" is 0, "/a/b" is 2. */
function depthOf(route) {
  return route === "/" ? 0 : route.split("/").filter((segment) => segment !== "").length;
}

/** The path a page's relative URLs are written against ("/" at depth 0). */
function assetPrefix(depth) {
  return depth === 0 ? "./" : "../".repeat(depth);
}

/** Vite's href="/assets/..." with base "./" becomes href="./assets/...". */
function relativiseAssets(html, prefix) {
  let out = html.split('src="./assets/').join('src="' + prefix + 'assets/');
  out = out.split('href="./assets/').join('href="' + prefix + 'assets/');
  // A build configured with an absolute base would have "/assets/" already.
  out = out.split('src="/assets/').join('src="' + prefix + 'assets/');
  out = out.split('href="/assets/').join('href="' + prefix + 'assets/');
  return out;
}

/**
 * Internal links become relative to the page.
 *
 * The app builds hrefs from its deployment base (router.ts), which is "/" while
 * this script renders. Absolute hrefs would be right when dist/ is served at a
 * domain root and wrong at a subdirectory - before JavaScript runs, that is;
 * after it, React re-renders the links with the base the page actually has. So
 * the static markup keeps links relative ("../../guides/styling"), which is
 * correct at any base and any depth, and the client's own render takes over.
 */
function relativiseLinks(html, depth) {
  const pattern = new RegExp('href="(/[^"]*)"', "gu");
  return html.replace(pattern, (whole, target) => {
    const rest = target.slice(1);
    const relativeHref = depth === 0 ? "./" + rest : "../".repeat(depth) + rest;
    return 'href="' + relativeHref + '"';
  });
}

/** The whole document for one route, from the built template and the render. */
function documentFor(templateHead, markup, title, route) {
  const depth = depthOf(route);
  document.head.innerHTML = templateHead;
  if (title !== "") {
    document.title = title;
  }
  document.body.innerHTML = "";
  const root = document.createElement("div");
  root.id = "root";
  root.innerHTML = markup;
  document.body.append(root);
  const serialised = "<!doctype html>\n" + document.documentElement.outerHTML;
  return relativiseLinks(relativiseAssets(serialised, assetPrefix(depth)), depth);
}

async function prerender() {
  if (!existsSync(indexFile)) {
    console.error("prerender-pages: dist/index.html is missing - run the vite build first.");
    process.exit(1);
  }
  const template = readFileSync(indexFile, "utf8");
  installDom(template);

  // The app decides at import time whether it is being prerendered or booted
  // (main.tsx reads this global), so it is set before main.tsx is imported -
  // otherwise the module mounts itself into #root as well, outside act.
  const { ROUTE_GLOBAL } = await import(pathToFileURL(join(docsRoot, "src", "router.ts")).href);
  globalThis[ROUTE_GLOBAL] = "/";

  // Imported after the DOM exists: react-dom reads document at import time, and
  // the app reads its route from the global set above.
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { App, siteRoutes } = await import(pathToFileURL(entryFile).href);

  const templateHead = document.head.innerHTML;
  const routes = [...new Set(siteRoutes)];

  /** Mounts the app at one route and returns its markup and title. */
  async function renderRoute(route) {
    globalThis[ROUTE_GLOBAL] = route;
    document.head.innerHTML = templateHead;
    document.body.innerHTML = '<div id="root"></div>';
    const stage = document.createElement("div");
    document.body.append(stage);
    const root = createRoot(stage);
    try {
      await act(async () => {
        root.render(createElement(App));
      });
      // A second, empty act gives queued effects a turn before serialising.
      await act(async () => {});
      return { markup: stage.innerHTML, title: document.title };
    } finally {
      try {
        await act(async () => {
          root.unmount();
        });
      } catch {
        // A page that cannot unmount is being thrown away with the DOM it made.
      }
      stage.remove();
    }
  }

  const pages = [];
  for (const route of routes) {
    const { markup, title } = await renderRoute(route);
    const html = documentFor(templateHead, markup, title, route);
    const file = outputFileFor(route);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    const sibling = siblingFileFor(route);
    if (sibling !== undefined) {
      writeFileSync(sibling, html);
    }
    pages.push({ route, file, bytes: Buffer.byteLength(html) });
  }

  // The 404 page: dist/404.html, which is what a static host serves for a URL
  // that matches no file. It is the same NotFound route the client renders.
  const notFound = await renderRoute("/404");
  const notFoundHtml = documentFor(templateHead, notFound.markup, notFound.title, "/");
  writeFileSync(notFoundFile, notFoundHtml);
  pages.push({ route: "/404", file: notFoundFile, bytes: Buffer.byteLength(notFoundHtml) });

  const total = pages.reduce((sum, page) => sum + page.bytes, 0);
  console.log("prerender-pages: " + pages.length + " pages from " + relative(process.cwd(), distDir));
  for (const page of pages) {
    console.log("  " + String(page.bytes).padStart(7) + " B  " + page.route);
  }
  console.log("prerender-pages: " + (total / 1024).toFixed(1) + " KiB of static HTML");
  const empty = pages.filter((page) => page.bytes < 2000);
  if (empty.length > 0) {
    console.log("prerender-pages: " + empty.length + " suspiciously small pages (check the markup):");
    for (const page of empty) {
      console.log("  - " + page.route);
    }
  }
}

// ---------------------------------------------------------------------------
// Serving dist/ (the preview check, and a browser)
// ---------------------------------------------------------------------------

/**
 * What a static host would answer a URL path with: a file, a redirect to the
 * directory form, or undefined for a 404.
 *
 * The directory form matters. /components/button/ and /components/button are the
 * same page, but only one of them is a URL relative links resolve correctly
 * against, which is why every real static host redirects the second to the
 * first - and why this one has to as well.
 */
function resolveStatic(rootDir, pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const segments = decoded.split("/").filter((segment) => segment !== "");
  if (segments.some((segment) => segment === ".." || segment === ".")) {
    return undefined;
  }
  if (segments.length === 0) {
    return { file: join(rootDir, "index.html") };
  }
  const path = join(rootDir, ...segments);
  try {
    if (statSync(path).isFile()) {
      return { file: path };
    }
    if (statSync(path).isDirectory() && existsSync(join(path, "index.html"))) {
      return pathname.endsWith("/") ? { file: join(path, "index.html") } : { redirect: pathname + "/" };
    }
  } catch {
    // Not a directory; try the file spellings below.
  }
  const asHtml = path + ".html";
  if (existsSync(asHtml)) {
    return { file: asHtml };
  }
  return undefined;
}

function contentType(file) {
  if (file.endsWith(".html")) {
    return "text/html; charset=utf-8";
  }
  if (file.endsWith(".js")) {
    return "text/javascript; charset=utf-8";
  }
  if (file.endsWith(".css")) {
    return "text/css; charset=utf-8";
  }
  if (file.endsWith(".json")) {
    return "application/json; charset=utf-8";
  }
  if (file.endsWith(".svg")) {
    return "image/svg+xml";
  }
  return "text/plain; charset=utf-8";
}

/**
 * A static host, small on purpose: directory index, trailing-slash stripping,
 * .html fallback, 404.html. That is the behaviour a real host has, which is
 * what the built site is being checked against.
 */
function startServer(rootDir, mountPrefix, port = 0) {
  return new Promise((resolveStart) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      let pathname = url.pathname;
      if (mountPrefix !== "") {
        if (pathname === mountPrefix) {
          // A host answers the mount itself with a redirect to its index.
          response.writeHead(301, { location: mountPrefix + "/" });
          response.end();
          return;
        }
        if (!pathname.startsWith(mountPrefix + "/")) {
          response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
          response.end("outside the mount");
          return;
        }
        pathname = pathname.slice(mountPrefix.length) || "/";
      }
      const found = resolveStatic(rootDir, pathname);
      if (found === undefined) {
        const notFound = join(rootDir, "404.html");
        response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
        response.end(existsSync(notFound) ? readFileSync(notFound) : "not found");
        return;
      }
      if (found.redirect !== undefined) {
        // The redirect path is relative to the mount, like everything else the
        // resolver works in.
        response.writeHead(301, { location: mountPrefix + found.redirect });
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": contentType(found.file) });
      response.end(readFileSync(found.file));
    });
    server.listen(port, "127.0.0.1", () => {
      resolveStart({ server, port: server.address().port });
    });
  });
}

/** Every route the build wrote, read off the tree: the pages are the route list. */
function collectedRoutes() {
  const routes = [];
  for (const file of filesUnder(distDir, [])) {
    if (!file.endsWith("/index.html")) {
      continue;
    }
    const rel = relative(distDir, dirname(file)).split("/").join("/");
    routes.push(rel === "" ? "/" : "/" + rel);
  }
  routes.sort();
  return routes;
}

/**
 * Whether a reference is this build's to answer: a route of the site (no file
 * extension) or one of its assets. A link to a source file, an image a demo
 * points at, or an absolute URL is content - the Avatar example's deliberately
 * missing image is not a broken build - so those are not checked here.
 */
function isSiteReference(ref, pageUrl) {
  if (ref.startsWith("/") && !ref.startsWith("/assets/")) {
    return false;
  }
  const url = new URL(ref, pageUrl);
  if (url.pathname.includes("/assets/")) {
    return true;
  }
  const last = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
  return last === "" || !last.includes(".");
}

/** Every internal reference in a page: script, stylesheet, or link. */
function referencesIn(html) {
  const pattern = new RegExp('(?:src|href)="([^"]+)"', "gu");
  const refs = [];
  for (const match of html.matchAll(pattern)) {
    const ref = match[1];
    if (ref === undefined || ref === "" || ref.startsWith("#")) {
      continue;
    }
    if (ref.startsWith("http://") || ref.startsWith("https://") || ref.startsWith("mailto:") || ref.startsWith("data:") || ref.startsWith("//")) {
      continue;
    }
    refs.push(ref);
  }
  return refs;
}

async function check() {
  if (!existsSync(indexFile)) {
    console.error("check: dist/index.html is missing - run the build first.");
    process.exit(1);
  }
  const routes = collectedRoutes();
  if (routes.length === 0) {
    console.error("check: no pages in dist - run 'node scripts/prerender-pages.mjs' first.");
    process.exit(1);
  }
  const failures = [];
  const fail = (what, detail) => failures.push(what + ": " + detail);

  const { server, port } = await startServer(distDir, "");
  const base = "http://127.0.0.1:" + port;
  const seen = new Map();

  /** Fetches a reference once and remembers whether it was served. */
  async function reachable(href, pageUrl) {
    const url = new URL(href, pageUrl);
    const key = url.pathname;
    if (seen.has(key)) {
      return seen.get(key);
    }
    let ok = false;
    try {
      const response = await fetch(url);
      ok = response.status === 200;
    } catch {
      ok = false;
    }
    seen.set(key, ok);
    return ok;
  }

  for (const route of routes) {
    const url = base + (route === "/" ? "/" : route);
    const response = await fetch(url);
    const body = await response.text();
    if (response.status !== 200) {
      fail(route, "status " + response.status);
      continue;
    }
    if (!(response.headers.get("content-type") ?? "").includes("text/html")) {
      fail(route, "not served as text/html");
    }
    // The page, not a shell: the app's chrome, a heading, and a title.
    if (!body.includes('<div class="app">')) {
      fail(route, "no app markup");
    }
    if (!body.includes("<nav") || !body.includes("<main")) {
      fail(route, "no sidebar/content");
    }
    if (!body.includes("<h1")) {
      fail(route, "no heading");
    }
    const title = (new RegExp("<title>([^<]*)</title>", "u").exec(body) ?? [])[1] ?? "";
    if (title === "" || title === "ui-next docs") {
      fail(route, "title was not set (" + JSON.stringify(title) + ")");
    }
    if (body.includes('src="/assets/') || body.includes('href="/assets/')) {
      fail(route, "an asset URL is not relative (a subdirectory would break)");
    }
    for (const ref of referencesIn(body)) {
      if (isSiteReference(ref, url) && !(await reachable(ref, url))) {
        fail(route, "broken reference " + ref);
      }
    }
    if (route.startsWith("/components/")) {
      const name = route.split("/")[2];
      if (!body.includes('class="example"')) {
        fail(route, "no examples's markup");
      }
      if (!body.includes('id="' + name + "-")) {
        fail(route, "no example anchor id");
      }
    }
    if (route.startsWith("/guides/") && !body.includes('class="guide')) {
      fail(route, "no guide markup");
    }
    // Trailing slashes name the same document.
    if (route !== "/") {
      const slashed = await fetch(base + route + "/");
      const slashedBody = await slashed.text();
      if (slashed.status !== 200) {
        fail(route, "trailing slash status " + slashed.status);
      } else if (slashedBody !== body) {
        fail(route, "trailing slash served different markup");
      }
    }
  }

  // The 404 page.
  const notFound = await fetch(base + "/this-route-does-not-exist");
  const notFoundBody = await notFound.text();
  if (notFound.status !== 404) {
    fail("/404", "unknown route status " + notFound.status);
  }
  if (!notFoundBody.includes('href="./"')) {
    fail("/404", "no link home");
  }
  if (!notFoundBody.toLowerCase().includes("not found")) {
    fail("/404", "does not say it was not found");
  }

  // The same build served from a subdirectory: every reference has to stay
  // inside the mount, which is what relative URLs buy.
  const mounted = await startServer(distDir, "/sub");
  const mountedBase = "http://127.0.0.1:" + mounted.port;
  const sampled = [routes[0], routes[Math.floor(routes.length / 2)], routes[routes.length - 1]].filter(
    (route) => route !== undefined,
  );
  for (const route of sampled) {
    const url = mountedBase + "/sub" + (route === "/" ? "/" : route + "/");
    const response = await fetch(url);
    const body = await response.text();
    if (response.status !== 200) {
      fail("/sub" + route, "status " + response.status);
      continue;
    }
    if (body.includes('href="/') || body.includes('src="/')) {
      fail("/sub" + route, "an absolute URL breaks under a subdirectory");
    }
    for (const ref of referencesIn(body)) {
      if (!isSiteReference(ref, url)) {
        continue;
      }
      if (!new URL(ref, url).pathname.startsWith("/sub/")) {
        fail("/sub" + route, "reference leaves the mount: " + ref);
        continue;
      }
      if (!(await reachable(ref, url))) {
        fail("/sub" + route, "broken reference " + ref);
      }
    }
  }

  server.close();
  mounted.server.close();

  if (failures.length > 0) {
    console.error("check: " + failures.length + " failure(s)");
    for (const failure of failures) {
      console.error("  - " + failure);
    }
    process.exit(1);
  }
  console.log(
    "check: " + routes.length + " routes ok (status, markup, title, relative assets, trailing slash, 404), " +
      sampled.length + " served from /sub",
  );
}

/**
 * Serves dist/ for a browser session (the CDP check), until interrupted.
 * --sub mounts the same build under /sub, which is how the subdirectory claim is
 * checked with a real browser rather than by reading URLs.
 */
async function serve() {
  const portIndex = process.argv.indexOf("--port");
  const requested = portIndex === -1 ? 5322 : Number(process.argv[portIndex + 1] ?? 5322);
  const mount = process.argv.includes("--sub") ? "/sub" : "";
  const { server } = await startServer(distDir, mount, requested);
  console.log("prerender-pages: serving dist at http://127.0.0.1:" + requested + mount + "/ (Ctrl-C to stop)");
  await new Promise(() => {});
  server.close();
}

const mode = process.argv.includes("--check") ? "check" : process.argv.includes("--serve") ? "serve" : "prerender";
if (mode === "prerender") {
  await prerender();
} else if (mode === "check") {
  await check();
} else {
  await serve();
}
