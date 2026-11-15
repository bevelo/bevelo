// The harness the build-time checks share: a jsdom, the module hooks the
// workspace's TypeScript needs, and one function that mounts an example.
//
// Two build-time scripts use it and they must see the same DOM:
//   scripts/prerender.mjs   serialises each example's markup for the docs
//   ../../scripts/check-a11y.mjs  mounts each example and checks its ARIA
// A second copy of the jsdom setup would drift, and then the markup the docs
// ship and the markup the accessibility gate inspects would not be the same
// markup.
//
// Import order matters: the globals below have to exist before react-dom and
// the kit are loaded, so both are dynamic imports at the bottom of this module.

import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";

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

// A component that schedules work on a timer or a promise, and is unmounted
// before it settles, produces a rejection long after its example was serialised.
// That is not a build's business: log it and keep going.
process.on("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  console.log("examples: ignored a rejection from an example's async work: " + message);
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
  // The checker asks `root instanceof Document` to pick its id index; a missing
  // constructor here reads as "not a document" and silently narrows every check.
  Document: window.Document,
  ShadowRoot: window.ShadowRoot,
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

const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");

export { window };

/** Every example, as { component, example }. */
export async function loadExamples() {
  const { components } = await import("@ui-kit/examples");
  return components.flatMap((component) =>
    component.examples.map((example) => ({ component: component.name, example })),
  );
}

/**
 * Mounts one example, lets its layout effects settle, hands the live document
 * to `inspect`, and unmounts. The document is passed rather than the example's
 * container because portalled parts (dialog panels, tooltips, menus) belong to
 * the example but live under the layer root, outside its container.
 */
export async function withExample(example, inspect) {
  const container = window.document.createElement("div");
  window.document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(createElement(example.render));
    });
    // A second, empty act gives queued microtasks and effects a turn to run
    // before anything is read or serialised.
    await act(async () => {});
    return await inspect(container, window.document);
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
