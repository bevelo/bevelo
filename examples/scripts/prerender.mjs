#!/usr/bin/env node
// Prerenders every example to HTML, so the docs show real markup before the
// example mounts.
//
// The kit has no server renderer of its own: a component owns its DOM and builds
// it when it is placed on the page (the React adapter renders an empty container
// and the instance patches its own element inside a layout effect). "Prerender"
// here therefore means: stand up a DOM in Node, mount the example in it, let the
// layout effects run, and serialise what is left. That is the same markup the
// browser would produce, produced at build time.
//
// Two things are deliberate:
//
//  * jsdom and react-dom are the only dependencies, and both are already in the
//    workspace (jsdom 26.1.0 as a root devDependency, react-dom 19.1.1 as a
//    dependency of this package), so this runs offline.
//  * A failing example never fails the build. A static preview is an
//    optimisation; an example that throws in Node keeps rendering live in the
//    docs, and this script prints why it was skipped.
//
// How the registry is loaded: Node strips TypeScript types by itself, but it
// cannot transform JSX, and the registry (../src/index.ts) reaches .tsx files in
// this package and in @ui-kit/react. So a synchronous module hook transpiles
// .ts/.tsx with the workspace's own TypeScript, and resolves the extensionless
// relative imports the packages use ("./types", "./components/button"). Nothing
// is written to disk for that; the hook lives in this process only.
//
// Output: apps/docs/src/prerendered.json, { "<example-id>": "<html>" }, keys
// sorted. Generated file — do not edit it by hand; run
//   pnpm --filter @ui-kit/examples prerender

import { registerHooks } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const examplesRoot = resolve(here, "..");
const repoRoot = resolve(examplesRoot, "..");
const outFile = join(repoRoot, "apps", "docs", "src", "prerendered.json");

const RESOLVE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json"];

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

// A component that schedules work on a timer or a promise, and is unmounted
// before it settles, produces a rejection long after its example was serialised.
// That is not this build's business: log it and keep the output.
process.on("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  console.log("prerender: ignored a rejection from an example's async work: " + message);
});

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      // Only the relative, extensionless imports the packages actually use.
      if (!specifier.startsWith(".") || context.parentURL === undefined) {
        throw error;
      }
      const baseDir = dirname(fileURLToPath(context.parentURL));
      for (const candidate of candidatesFor(baseDir, specifier)) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (!url.endsWith(".ts") && !url.endsWith(".tsx")) {
      return nextLoad(url, context);
    }
    const fileName = fileURLToPath(url);
    const source = readFileSync(fileName, "utf8");
    const output = ts.transpileModule(source, { fileName, compilerOptions: transpileOptions });
    return { format: "module", source: output.outputText, shortCircuit: true };
  },
});

// The DOM the components believe they are in. jsdom covers the DOM surface the
// kit uses; ResizeObserver, IntersectionObserver and matchMedia are stubbed
// because components ask for them on mount and jsdom has no layout to answer
// with. MutationObserver is jsdom's own.
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const { window } = dom;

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

// The rest of the DOM interfaces. Components test their own DOM with instanceof
// (rendering a text node asks "node instanceof Text"), so every interface name
// they can reach for has to be the very object jsdom made, not a lookalike.
for (const name of Object.getOwnPropertyNames(window)) {
  if (!/^(HTML|SVG|DOM|CSS)[A-Za-z]*$/.test(name) && !/Event$/.test(name)) {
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

// Imported after the globals exist: react-dom reads the document at import time.
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { components } = await import("@ui-kit/examples");

const allExamples = components.flatMap((component) =>
  component.examples.map((example) => ({ component: component.name, example })),
);

/** Mounts one example, lets its layout effects settle, and returns its HTML. */
async function renderExample(example) {
  const container = window.document.createElement("div");
  window.document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(createElement(example.render));
    });
    // A second, empty act gives queued microtasks and effects a turn to run
    // before anything is serialised.
    await act(async () => {});
    return container.innerHTML;
  } finally {
    try {
      await act(async () => {
        root.unmount();
      });
    } catch {
      // An example that cannot unmount is being thrown away with the container.
    }
    container.remove();
  }
}

const prerendered = {};
const skipped = [];

for (const { example } of allExamples) {
  try {
    const html = await renderExample(example);
    if (html.trim() === "") {
      // The example mounts, but its markup lives in a portal (a dialog panel, a
      // toast) rather than under the example's own root. There is nothing to
      // paint before hydration, so the docs render this one live.
      skipped.push({ id: example.id, reason: "no markup under the example root (portalled content)" });
      continue;
    }
    prerendered[example.id] = html;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    skipped.push({ id: example.id, reason: message.split("\n")[0] });
  }
}

const sorted = Object.fromEntries(Object.entries(prerendered).sort(([a], [b]) => a.localeCompare(b)));
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(sorted, null, 2) + "\n");

const componentCount = components.length;
const exampleCount = allExamples.length;
console.log(
  `prerender: ${Object.keys(sorted).length}/${exampleCount} examples from ${componentCount} components -> ${outFile}`,
);
if (skipped.length > 0) {
  console.log(`prerender: ${skipped.length} skipped (the docs render these live):`);
  for (const { id, reason } of skipped) {
    console.log(`  - ${id}: ${reason}`);
  }
}
