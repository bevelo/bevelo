#!/usr/bin/env node
// Micro-benchmark for @bevelo/core primitive hot paths and @bevelo/react createParts render isolation.
//
// Usage:
//   node bench/perf/run-core-react.mjs

import { existsSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, defaultServerConditions } from "vite-plus";
import { JSDOM } from "jsdom";
import { extractExportPath, resolveSourceForExport } from "../../scripts/lib/package-exports.mjs";
import { round, summarize } from "./lib/stats.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(root, "../..");

const workspaceResolver = {
  name: "bevelo-workspace-exports",
  enforce: "pre",
  resolveId(id) {
    const match = /^@bevelo\/([^/]+)(\/.*)?$/.exec(id);
    if (match === null) return null;
    const pkgDir = join(repoRoot, "packages", match[1]);
    if (!existsSync(join(pkgDir, "package.json"))) return null;
    const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
    const exp = manifest.exports?.["." + (match[2] ?? "")];
    if (exp === undefined) return null;
    const resolved = resolveSourceForExport(pkgDir, exp);
    if (resolved !== undefined) return resolved;
    const raw = extractExportPath(exp);
    return raw === undefined ? null : join(pkgDir, raw);
  },
};

await build({
  configFile: false,
  root,
  logLevel: "warn",
  mode: "production",
  plugins: [workspaceResolver],
  resolve: { conditions: ["dev", ...defaultServerConditions] },
  build: {
    ssr: resolve(root, "../../packages/core/src/primitive.ts"),
    outDir: resolve(root, "dist-node"),
    emptyOutDir: false,
    minify: "esbuild",
    target: "node22",
    rolldownOptions: { output: { format: "es", entryFileNames: "core-primitive.mjs" } },
  },
  ssr: { noExternal: true },
});

const { definePrimitive } = await import(pathToFileURL(resolve(root, "dist-node/core-primitive.mjs")).href);

function benchNs(name, fn, batch = 10000, warmup = 5, samples = 15) {
  for (let i = 0; i < warmup; i++) fn(batch);
  const times = [];
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    fn(batch);
    const dt = performance.now() - t0;
    times.push((dt * 1e6) / batch);
  }
  const s = summarize(times);
  console.log(`${name.padEnd(44)} median=${round(s.median, 1)} ns/op  p95=${round(s.p95, 1)} ns/op`);
}

const probe = definePrimitive({
  name: "bench-probe",
  defaults: { count: 0, label: "ok" },
  controlled: ["count"],
  state: (o) => ({ count: o.count ?? 0 }),
  slots: (s, o) => ({
    root: {
      tag: "div",
      selects: () => [s.count],
      attrs: () => ({ "data-count": String(s.count), "aria-label": String(o.label ?? "") }),
    },
  }),
});

const inst = probe({ count: 1, label: "ok" });
const noopPayload = { count: 1, label: "ok" };
const payA = { count: 2, label: "ok" };
const payB = { count: 1, label: "ok" };

benchNs("core: primitive.update (no-op)", (n) => {
  for (let i = 0; i < n; i++) inst.update(noopPayload);
}, 50000);

benchNs("core: primitive.update (controlled flip)", (n) => {
  for (let i = 0; i < n; i++) inst.update((i & 1) === 0 ? payA : payB);
}, 20000);

benchNs("core: primitive.part (hot read)", (n) => {
  for (let i = 0; i < n; i++) inst.part("root");
}, 20000);

inst.dispose();

// Measure React createParts render isolation with 200 items in jsdom
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import("react")).default ?? (await import("react"));
const { createElement, memo } = React;
const ReactDOM = (await import("react-dom")).default ?? (await import("react-dom"));
const { flushSync } = ReactDOM;
const { createRoot } = (await import("react-dom/client")).default ?? (await import("react-dom/client"));

await build({
  configFile: false,
  root,
  logLevel: "warn",
  mode: "production",
  plugins: [workspaceResolver],
  resolve: { conditions: ["dev", ...defaultServerConditions] },
  build: {
    ssr: resolve(root, "../../packages/react/src/headless.tsx"),
    outDir: resolve(root, "dist-node"),
    emptyOutDir: false,
    minify: "esbuild",
    target: "node22",
    rolldownOptions: {
      external: [/^react(-dom)?(\/|$)/],
      output: { format: "es", entryFileNames: "react-headless.mjs" },
    },
  },
  ssr: { noExternal: /^(?!react(-dom)?(\/|$))/ },
});

const { createParts } = await import(pathToFileURL(resolve(root, "dist-node/react-headless.mjs")).href);

const listPrimitive = definePrimitive({
  name: "bench-list",
  defaults: { selected: 0 },
  state: (o) => ({ selected: o.selected ?? 0 }),
  api: ({ get, set }) => ({
    select: (index) => set({ selected: index }),
    selected: () => get().selected,
  }),
  slots: (s) => ({
    root: { tag: "div", role: "listbox", selects: () => [] },
    item: {
      tag: "div",
      role: "option",
      selects: (_s, _o, addr) => [s.selected === addr.index],
      attrs: (_s, _o, addr) => ({ "aria-selected": String(s.selected === addr.index) }),
    },
  }),
});

const List = createParts(listPrimitive, { root: "div", item: "div" });
let itemRenderDelta = 0;
let capturedApi;

const BenchItem = memo(function BenchItem({ index }) {
  return createElement(List.Item, {
    index,
    render: (props) => {
      itemRenderDelta += 1;
      return createElement("div", props, String(index));
    },
  });
});

function Capture() {
  capturedApi = List.useHandle().api;
  return null;
}

const host = document.createElement("div");
document.body.append(host);
const reactRoot = createRoot(host);
const children = [createElement(Capture, { key: "cap" })];
for (let i = 0; i < 200; i++) children.push(createElement(BenchItem, { key: i, index: i }));

flushSync(() => {
  reactRoot.render(createElement(List.Root, null, ...children));
});

const updateMs = [];
let maxRendersPerMove = 0;
for (let step = 1; step <= 20; step++) {
  itemRenderDelta = 0;
  const t0 = performance.now();
  flushSync(() => {
    capturedApi.select(step);
  });
  updateMs.push(performance.now() - t0);
  if (itemRenderDelta > maxRendersPerMove) maxRendersPerMove = itemRenderDelta;
}
const rSummary = summarize(updateMs);
console.log(
  `${"react: createParts 200-item select".padEnd(44)} median=${round(rSummary.median, 3)} ms/op  renders/move=${maxRendersPerMove}/200`,
);

flushSync(() => {
  reactRoot.unmount();
});
