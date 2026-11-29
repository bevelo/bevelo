#!/usr/bin/env node
// Which [data-slot] names the ported stylesheets expect, and which ones our core
// actually emits. The gap is the work list: a stylesheet rule can only match an
// element that exists, so a name nobody emits is a part still to port.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const cssDir = join(root, "examples/styles");
const componentsDir = join(root, "packages/core/src/components");

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : path.endsWith(".css") ? [path] : [];
  });
}

const expected = new Map();
for (const file of walk(cssDir)) {
  const component = file.split("/").pop().replace(/\.css$/, "");
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(/\[data-slot="([a-z0-9-]+)"/g)) {
    const set = expected.get(match[1]) ?? new Set();
    set.add(component);
    expected.set(match[1], set);
  }
}

const emitted = new Set();
for (const file of readdirSync(componentsDir)) {
  if (!file.endsWith(".ts")) continue;
  const text = readFileSync(join(componentsDir, file), "utf8");
  for (const match of text.matchAll(/"data-slot": "([a-z0-9-]+)"/g)) emitted.add(match[1]);
}

// Scaffolding names belong to the example layer's own layout (a stack, a card, a
// hint), not to a component part: the reference writes those in its demo markup and
// we write classes instead. Counting them as missing would hide the real work list.
const SCAFFOLDING = new Set([
  "stack", "row", "grid", "grid-2", "card", "hint", "output", "list", "controls",
  "scroll", "visually-hidden", "badge", "spinner", "swatch", "ticks", "bottom-fade",
  "top-fade", "field-control", "field-label", "select-label", "dialog-title", "dialog-content",
  "dialog-description", "dialog-close", "dialog-shortcut", "popover-title", "popover-description",
  "popover-close", "popover-arrow",
]);

const missing = [...expected.keys()]
  .filter((name) => !emitted.has(name) && !SCAFFOLDING.has(name))
  .sort();
const extra = [...emitted].filter((name) => !expected.has(name)).sort();

const byComponent = new Map();
for (const name of missing) {
  for (const component of expected.get(name)) {
    const list = byComponent.get(component) ?? [];
    list.push(name);
    byComponent.set(component, list);
  }
}

const report = {
  expected: expected.size,
  emitted: emitted.size,
  missing: missing.length,
  byComponent: Object.fromEntries([...byComponent].sort((a, b) => b[1].length - a[1].length)),
  extra: extra.length,
};

// The source scan misses slots a component builds from a variable, so the
// authoritative answer comes from the rendered docs: every component page is
// loaded once and every [data-slot] it paints is recorded.
if (process.argv.includes("--dom")) {
  const { chromium } = await import("playwright");
  // The docs site's own port. 5321 was the Next app, which no longer exists.
  const base = process.env.AUDIT_BASE_URL ?? "http://localhost:5322";
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  const seen = new Set();
  // The React tree is the DOM reference: every component page exists there,
  // hand-written, and the shared /docs/components URLs redirect to it.
  const components = readdirSync(join(root, "apps/docs-tanstack/src/content/docs/react/components"))
    .filter((file) => file.endsWith(".mdx") && file !== "index.mdx")
    .map((file) => file.replace(/\.mdx$/, ""));
  for (const component of components) {
    await page.goto(base + "/docs/components/" + component, { waitUntil: "networkidle", timeout: 45000 });
    const slots = await page.evaluate(() =>
      [...new Set([...document.querySelectorAll("[data-slot]")].map((el) => el.getAttribute("data-slot")))],
    );
    for (const slot of slots) seen.add(slot);
  }
  await browser.close();
  const domMissing = missing.filter((name) => !seen.has(name));
  report.domMissing = domMissing;
  console.log("slots seen in the rendered docs: " + String(seen.size));
  console.log("still missing after the DOM check: " + String(domMissing.length));
  const by = {};
  for (const name of domMissing) {
    for (const component of expected.get(name)) (by[component] ??= []).push(name);
  }
  for (const [component, names] of Object.entries(by).sort((a, b) => b[1].length - a[1].length).slice(0, 25)) {
    console.log("  " + component + " (" + String(names.length) + "): " + names.join(", "));
  }
}

writeFileSync(join(root, "docs/selector-coverage.json"), JSON.stringify(report, null, 2) + "\n");

console.log(`slots expected by the ported stylesheets: ${report.expected}`);
console.log(`slots emitted by core: ${report.emitted}`);
console.log(`missing (scaffolding excluded): ${report.missing}`);
for (const [component, names] of Object.entries(report.byComponent).slice(0, 20)) {
  console.log(`  ${component} (${names.length}): ${names.join(", ")}`);
}