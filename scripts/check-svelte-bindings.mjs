#!/usr/bin/env node
// The svelte binding-coverage ratchet.
//
// Svelte renders parts by spreading `partProps`, which carries attributes and
// listeners but never invokes a slot's `bind`. A slot's binding (dismissal,
// positioning, roving focus, drag runtimes) only fires through
// `use:bindPartAction`. A template that forgets the action compiles fine and
// even passes behavior-light tests while the DOM runtime is dead — the menu's
// Escape dismissal shipped exactly that failure.
//
// This check walks every svelte component, maps template variables to the
// primitive slots they render, and fails when an element renders a slot whose
// primitive declares `bind` without attaching the action.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

/** Slots exempt from the rule, as `file:solt` — host-composed strict variants
 * bind manually, and a few parts are rendered through shared components. */
const EXEMPT = new Set([
  "sortable-board-strict.svelte:root",
  "virtual-list-strict.svelte:root",
]);

/** Step 1: slot names carrying `bind` per primitive, by shallow scan. */
function slotsWithBind(source) {
  const hits = new Set();
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // slot keys are identifiers or quoted hyphenated names ending in `: {`
    const match = line.match(/^\s{2,10}(?:"([a-z][a-z-]*)"|'([a-z][a-z-]*)'|([a-z][a-zA-Z]*))\s*:\s*\{\s*$/);
    if (match === null) continue;
    const key = match[1] ?? match[2] ?? match[3];
    const indent = line.length - line.trimStart().length;
    // scan the slot body: up to 60 lines, stop when indentation returns
    for (let j = i + 1; j < Math.min(i + 60, lines.length); j++) {
      const body = lines[j];
      if (/^\s*bind\s*:/.test(body)) {
        hits.add(key);
        break;
      }
      const trimmed = body.trim();
      if (trimmed !== "" && body.length - body.trimStart().length <= indent && /^[}\w"']/.test(trimmed) === false) break;
      if (trimmed !== "" && body.length - body.trimStart().length <= indent && trimmed.endsWith("},") && j > i + 2) break;
      if (trimmed !== "" && body.length - body.trimStart().length < indent) break;
      if (trimmed !== "" && body.length - body.trimStart().length === indent && /^\w/.test(trimmed) && trimmed.includes(":") === false) break;
      if (trimmed !== "" && body.length - body.trimStart().length === indent && /^[a-zA-Z"']/.test(trimmed) && /:\s*\{?\s*$/.test(trimmed)) break;
    }
  }
  return hits;
}

/** Step 2: which primitive does each svelte file use? */
function primitiveOf(source) {
  const match = source.match(/usePrimitive\(([a-zA-Z]+)Primitive/);
  return match === null ? null : match[1];
}

/** Step 3: template variables -> slot names. */
function partVariables(source) {
  const map = new Map();
  for (const match of source.matchAll(/(?:const\s+(\w+)\s*=\s*\$derived(?:\.by)?\(\s*(?:\(\)\s*=>\s*)?handle\.part\("([^"]+)")|(?:@const\s+(\w+)\s*=\s*handle\.part\("([^"]+)")/g)) {
    const variable = match[1] ?? match[3];
    const slot = match[2] ?? match[4];
    map.set(variable, slot);
  }
  return map;
}

const primitivesDir = join(root, "packages", "core", "src", "primitives");
const svelteDir = join(root, "packages", "svelte", "src");

// camelCase primitive name -> file, e.g. navigationMenu -> navigation-menu.ts
function primitiveFile(name) {
  const kebab = name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  return join(primitivesDir, kebab + ".ts");
}

const violations = [];
for (const file of readdirSync(svelteDir)) {
  if (!file.endsWith(".svelte")) continue;
  if (file.includes("-strict")) continue;
  const source = readFileSync(join(svelteDir, file), "utf8");
  const primitive = primitiveOf(source);
  if (primitive === null) continue;
  const path = primitiveFile(primitive);
  let slots;
  try {
    slots = slotsWithBind(readFileSync(path, "utf8"));
  } catch {
    continue;
  }
  if (slots.size === 0) continue;
  const variables = partVariables(source);
  for (const [variable, slot] of variables) {
    if (!slots.has(slot)) continue;
    if (EXEMPT.has(file + ":" + slot)) continue;
    // every element rendering this variable must attach the action
    const elementPattern = new RegExp(`<svelte:element this=\\{${variable}\\.tag\\}[^>]*`, "g");
    for (const element of source.matchAll(elementPattern)) {
      if (!element[0].includes("use:bindPartAction")) {
        violations.push(`${file}: <${variable}> renders slot "${slot}" without use:bindPartAction`);
      }
    }
  }
}

// HiddenInput is the shared carrier boundary the variable scan cannot type:
// its `part` is whichever primitive input slot the caller passes. Every such
// slot must still cross the binding channel here, so this file has an explicit
// rule rather than a slot inference.
const hiddenInput = readFileSync(join(svelteDir, "hidden-input.svelte"), "utf8");
if (hiddenInput.includes("<svelte:element this={part.tag}") && !hiddenInput.includes("use:bindPartAction")) {
  violations.push("hidden-input.svelte: carrier parts render without use:bindPartAction");
}

if (violations.length > 0) {
  console.error("svelte binding coverage: " + violations.length + " violation(s)");
  for (const violation of violations) console.error("  " + violation);
  process.exit(1);
}
console.log("svelte binding coverage: clean");
