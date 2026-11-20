// Builds the examples the docs load and their stylesheets, or the ones named:
// `node scripts/build-examples.mjs react styles`. Each framework but web is
// also rendered to HTML in Node, which the docs show until an example mounts.
//
// Ported from the reference kit's examples/scripts/build.mjs: same modes, same
// manifest/prerender/styles contract, output into this app's public/examples.
// One deliberate difference: the reference's adapters render on the server, so
// its prerender pass is each framework's own renderToString. This kit's Vue,
// Svelte and Solid adapters fill their host onMounted — the server render is
// an empty container by design — so their prerender mounts the real client
// bundle into jsdom and serializes what mounted. React keeps renderToString:
// its examples are plain React trees the server can see.
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const examplesDir = join(appDir, "..", "..", "examples");
const configFile = join(appDir, "vite.examples.config.ts");

const all = ["react", "vue", "svelte", "solid", "web", "styles"];
const named = process.argv.slice(2);
const unknown = named.filter((framework) => !all.includes(framework));
if (unknown.length) {
  throw new Error(`No examples build for ${unknown.join(", ")}`);
}

await Promise.all(
  (named.length ? named : all).map(async (mode) => {
    await build({ configFile, mode, logLevel: "warn" });
    if (mode === "react" || mode === "vue" || mode === "svelte" || mode === "solid") {
      await prerender(mode);
    }
  }),
);

// The page-facing data (bundle URLs, prerendered HTML, highlighted sources) is
// generated from what the builds just wrote, so it only makes sense once every
// requested mode has run.
const { execFileSync } = await import("node:child_process");
execFileSync(process.execPath, [join(appDir, "scripts/generate-example-data.mjs")], {
  stdio: "inherit",
});

async function prerender(mode) {
  if (mode !== "react") {
    return prerenderMounted(mode);
  }
  await build({ configFile, mode, logLevel: "warn", build: { ssr: true } });
  const { examples, render } = await import(
    join(examplesDir, "node_modules/.prerender", mode, `${mode}.js`)
  );
  const html = {};
  const failed = [];
  for (const [file, load] of Object.entries(examples)) {
    const name = file
      .replace(/^\.\.\/(components\/)?/, "")
      .replace(new RegExp(`/${mode}/(.+)\\.\\w+$`), "/$1");
    try {
      // The markers are for hydration, and the docs replace this HTML instead.
      html[name] = (await render(await load())).replace(/<!--[^]*?-->/g, "");
    } catch {
      failed.push(name);
    }
  }
  await writeFile(
    join(appDir, "public/examples", mode, "prerender.json"),
    JSON.stringify(html),
  );
  if (failed.length) {
    console.warn(`${mode}: ${failed.join(", ")} render only in the browser.`);
  }
}

// Mounts each built example into a jsdom document with the same mount helper
// the docs page uses, then serializes the host. What the adapters place
// onMounted — the whole kit DOM — is what lands in the HTML, which is exactly
// what a reader's browser produces a moment later.
async function prerenderMounted(mode) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  installDom(dom.window);

  const folder = join(appDir, "public/examples", mode);
  const manifest = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
  const entries = Object.values(manifest).filter(
    (chunk) => chunk.isEntry && chunk.name?.includes("/") && chunk.name !== "mount",
  );
  const mountEntry = Object.values(manifest).find(
    (chunk) => chunk.isEntry && chunk.name === "mount",
  );
  if (!mountEntry) {
    throw new Error(`${mode}: the build produced no mount module`);
  }
  const { mount } = await import(pathToFileURL(join(folder, mountEntry.file)).href);

  const html = {};
  const failed = [];
  for (const entry of entries) {
    try {
      const [module] = await Promise.all([
        import(pathToFileURL(join(folder, entry.file)).href),
      ]);
      const host = dom.window.document.createElement("div");
      dom.window.document.body.append(host);
      const cleanup = mount(module, host);
      // Mount effects (onMounted, Svelte's flush, Solid's render) settle on a
      // task; serializing before it would write the pre-effect DOM.
      await new Promise((resolve) => setTimeout(resolve, 0));
      html[entry.name] = host.innerHTML;
      cleanup?.();
      host.remove();
    } catch {
      failed.push(entry.name);
    }
  }
  await writeFile(join(folder, "prerender.json"), JSON.stringify(html));
  console.log(
    `${mode}: ${Object.keys(html).length} prerendered, ${failed.length} browser-only` +
      (failed.length ? ` (${failed.join(", ")})` : ""),
  );
}

// The globals the client bundles touch. Anything Node already provides
// (timers, URL, fetch, crypto) is left alone; the rest comes off the jsdom
// window, with the few APIs jsdom does not implement stubbed.
function installDom(window) {
  const names = [
    "window", "document", "navigator", "location", "history", "self", "top", "parent",
    "frames", "HTMLElement", "HTMLAnchorElement", "HTMLButtonElement", "HTMLInputElement",
    "Element", "Node", "DocumentFragment", "Text", "Comment", "Event", "CustomEvent",
    "MouseEvent", "PointerEvent", "KeyboardEvent", "FocusEvent", "InputEvent", "UIEvent",
    "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
    "SVGElement", "DOMParser", "XMLSerializer", "NodeFilter", "NodeList", "HTMLCollection",
    "FileReader", "Blob", "FormData", "ShadowRoot", "CSSStyleDeclaration",
  ];
  for (const name of names) {
    if (globalThis[name] === undefined && window[name] !== undefined) {
      globalThis[name] = window[name];
    }
  }
  // Every DOM constructor jsdom implements that the list above missed
  // (HTMLTextAreaElement and friends): functions only, so storage, indexedDB
  // and the like stay Node's or absent.
  for (const name of Object.getOwnPropertyNames(window)) {
    if (globalThis[name] === undefined && typeof window[name] === "function") {
      globalThis[name] = window[name];
    }
  }
  globalThis.PointerEvent ??= class PointerEvent extends window.Event {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.matchMedia ??= () => ({
    matches: false,
    media: "",
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  });
  window.Element.prototype.scrollIntoView ??= () => {};
  window.Element.prototype.scrollTo ??= () => {};
  window.HTMLElement.prototype.scrollTo ??= () => {};
  window.Element.prototype.scrollBy ??= () => {};
}
