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
// The jsdom, the module hooks and the mounting live in ./harness.mjs, which
// ../../scripts/check-a11y.mjs uses too: the markup the docs ship and the markup
// the accessibility gate inspects have to be the same markup.
//
// Output: apps/docs/src/prerendered.json, { "<example-id>": "<html>" }, keys
// sorted. Generated file — do not edit it by hand; run
//   pnpm --filter @ui-kit/examples prerender

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadExamples, withExample } from "./harness.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");
const outFile = join(repoRoot, "apps", "docs", "src", "prerendered.json");

const allExamples = await loadExamples();

const prerendered = {};
const skipped = [];

for (const { example } of allExamples) {
  try {
    const html = await withExample(example, (container) => container.innerHTML);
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

const componentCount = new Set(allExamples.map((entry) => entry.component)).size;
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
