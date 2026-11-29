#!/usr/bin/env node
// The payload-fallback ratchet.
//
// The kernel diffs update payloads by identity. A fresh `?? []` or `?? {}`
// built inside a primitive options object is a new reference on every render,
// so once the host omits the prop each pass resynchronizes state, notifies
// subscribers and re-renders — the loop that first surfaced as React's
// "Maximum update depth exceeded" in the menu. Fallbacks must be hoisted
// module constants. This check flags object-literal properties whose value
// is a fresh empty array or object inside adapter sources. Render-local uses
// (`.map` chains, spreads) are not payload-shaped and pass.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const TARGETS = [
  ["packages/react/src", ".tsx"],
  ["packages/solid/src", ".tsx"],
  ["packages/vue/src", ".ts"],
  ["packages/svelte/src", ".svelte"],
];

const violations = [];
for (const [dir, ext] of TARGETS) {
  let files;
  try {
    files = readdirSync(join(root, dir));
  } catch {
    continue;
  }
  for (const file of files) {
    if (!file.endsWith(ext)) continue;
    if (file.includes("-strict") || file === "headless.tsx" || file === "headless.ts" || file === "headless.svelte.ts") continue;
    const path = join(root, dir, file);
    const lines = readFileSync(path, "utf8").split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      // payload shape: `key: expression ?? []` or `?? {}` as an object-literal property,
      // excluding spread-local uses (`...x ?? {}` never parses, but style merges read
      // `{ ...(style ?? {}) }`, which is render-local, so those are filtered by the
      // leading spread inside the value).
      const match = line.match(/^[a-zA-Z][a-zA-Z0-9]*\s*:\s*[^,]*\?\?\s*(\[\]|\{\})\s*,?\s*$/);
      if (match === null) continue;
      if (line.includes("...")) continue;
      violations.push(`${dir}/${file}:${i + 1}: ${line.slice(0, 80)}`);
    }
  }
}

if (violations.length > 0) {
  console.error("payload fallback check: " + violations.length + " violation(s)");
  for (const violation of violations) console.error("  " + violation);
  process.exit(1);
}
console.log("payload fallback check: clean");
