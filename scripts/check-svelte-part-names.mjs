#!/usr/bin/env node
// The svelte part-name ratchet.
//
// `handle.part("name")` is a stringly typed edge: a misspelling compiles, renders
// nothing, and behavior-light tests stay green. PasswordInput shipped exactly that
// failure by asking for `"bar"` while the primitive declares `"strength-level"`.
// This check resolves every literal part lookup against the primitive's declared
// slots, using the same source scanner as the composition-surface check.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { primitiveSlots } from "./lib/source-scan.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const primitivesDir = join(root, "packages", "core", "src", "primitives");
const svelteDir = join(root, "packages", "svelte", "src");

// Slots inherited through a family helper rather than declared in the primitive's
// own returned object. Drawer and Sheet spread dialogFamilySlots, and EmptyState
// and ErrorState spread statusScreenSlots; listing those facts here records the
// inherited slots rather than silently allowlisting.
const EXTRA_SLOTS = new Map([
  [
    "drawerPrimitive",
    ["backdrop", "title", "description", "content", "panel-content"],
  ],
  [
    "sheetPrimitive",
    ["backdrop", "title", "description", "content", "panel-content"],
  ],
  [
    "emptyStatePrimitive",
    ["icon", "title", "description", "content", "action"],
  ],
  [
    "errorStatePrimitive",
    ["icon", "title", "description", "content", "action"],
  ],
]);

function primitiveIndex() {
  const index = new Map();
  for (const entry of readdirSync(primitivesDir)) {
    if (!entry.endsWith(".ts")) continue;
    const path = join(primitivesDir, entry);
    const source = readFileSync(path, "utf8");
    for (const match of source.matchAll(/export const ([A-Za-z0-9_]+Primitive)\b/gu)) {
      index.set(match[1], path);
    }
  }
  return index;
}

const primitives = primitiveIndex();
const violations = [];

for (const file of readdirSync(svelteDir)) {
  if (!file.endsWith(".svelte")) continue;
  if (file.includes("-strict")) continue;
  const path = join(svelteDir, file);
  const source = readFileSync(path, "utf8");
  const use = source.match(/usePrimitive\(([A-Za-z0-9_]+Primitive)/u);
  if (use === null) continue;
  const primitiveName = use[1];
  const primitivePath = primitives.get(primitiveName);
  if (primitivePath === undefined) {
    violations.push(`${file}: cannot resolve ${primitiveName}`);
    continue;
  }
  const slots = new Set(primitiveSlots(readFileSync(primitivePath, "utf8")));
  for (const extra of EXTRA_SLOTS.get(primitiveName) ?? []) slots.add(extra);
  const used = new Set();
  for (const match of source.matchAll(/handle\.part\(\s*["']([^"']+)["']/gu)) {
    used.add(match[1]);
  }
  for (const name of [...used].sort()) {
    if (!slots.has(name)) {
      violations.push(`${file}: slot "${name}" is not declared by ${primitiveName}`);
    }
  }
}

if (violations.length > 0) {
  console.error("svelte part names: " + violations.length + " violation(s)");
  for (const violation of violations) console.error("  " + violation);
  process.exit(1);
}
console.log("svelte part names: clean");
