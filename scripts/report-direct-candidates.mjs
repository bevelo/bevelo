#!/usr/bin/env node
// Which wrappers can take `element: "direct"`.
//
// The option renders a component's own root element instead of a container
// holding it, so it is available for a component that satisfies both of:
//
//   no content slot   the slot is an element the component created, and only the
//                     container path can portal React's children into it
//   no portal root    the renderer moves a portalled root under the platform's
//                     layer root, which React does not own
//
// Both are static facts about a component's source: `contentSlot(` / `panelSlot(`
// for the first, `portal: true` on a root description for the second. This script
// reads them and prints three lists — ready now, blocked by a slot, blocked by a
// portal — so the decision to widen the option is made against the source rather
// than against a guess.
//
// One inheritance the file-local scan would miss: a component that delegates to
// another one inherits that one's root. The dialog family's panel is portalled by
// `setupDialog`, not by the components that call it; a context menu and a trigger
// menu are `menu(...)` with an anchor, so their root is menu's portalled root.
// A file-local flag would call all of them ready, which is the failure mode this
// script exists to avoid — so the scan follows the two delegations it can see.
//
// It is a report, not a gate: a component that could opt in is not a component
// that must.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const components = join(root, "packages/core/src/components");

const names = readdirSync(components)
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .map((file) => file.slice(0, -3))
  .sort();

const ready = [];
const hasSlot = [];
const hasPortal = [];
const both = [];
const interactiveOnly = [];

for (const name of names) {
  const source = readFileSync(join(components, name + ".ts"), "utf8");
  // A slot is claimed when the component renders one: `contentSlot(slots, ...)`
  // or `panelSlot(...)`. Reading the call rather than the import keeps a file
  // that imports the helper but never offers a slot on the right side.
  const slot = /\b(?:contentSlot|panelSlot)\s*\(/u.test(source);
  // A portalled root is declared here (`portal: true`) or inherited from a
  // component this one builds and returns: the dialog family's `setupDialog`, or
  // `menu(...)` for the three components that are a menu with a different anchor.
  const portal =
    /portal:\s*true/u.test(source) ||
    /\bsetupDialog\s*\(/u.test(source) ||
    /\bmenu\s*\(/u.test(source);
  // A third blocker, found by trying: a component that reads its own event
  // handlers off `instance.element` breaks on the direct path, because React
  // commits a different element and the handler the instance attached is on the
  // detached one. `rating` passed both static checks and lost its click handler
  // when switched. A definition with a machine is the same hazard in a different
  // shape — its state legitimately outgrows the props a render reads.
  // A fourth blocker: `mount(element)` attaches to the instance's own element —
  // an image listener, a scroll listener, a virtualiser's binding. On the direct
  // path React commits a different element, so a mount-time listener would sit on
  // a node no one sees. This is why avatar, image, virtual-list and waterfall stay
  // on the container despite passing every other check.
  const interactive =
    /\bmachine\s*\(/u.test(source) || /on:\s*\{/u.test(source) || /\bmount\s*\(/u.test(source);
  if (slot && portal) both.push(name);
  else if (slot) hasSlot.push(name);
  else if (portal) hasPortal.push(name);
  else if (interactive) interactiveOnly.push(name);
  else ready.push(name);
}

const wrap = (list) => {
  if (list.length === 0) return "  (none)";
  const lines = [];
  let line = "  ";
  for (const name of list) {
    if (line.length + name.length + 2 > 96) {
      lines.push(line.trimEnd());
      line = "  ";
    }
    line += name + ", ";
  }
  lines.push(line.replace(/, $/u, ""));
  return lines.join("\n");
};

console.log("wrappers that can take element: \"direct\"\n");
console.log("ready now — no slot, no portal root (" + String(ready.length) + " of " + String(names.length) + ")");
console.log(wrap(ready));
console.log("\nblocked by a content slot (" + String(hasSlot.length) + ")");
console.log(wrap(hasSlot));
console.log("\nblocked by an interaction of its own (" + String(interactiveOnly.length) + ")");
console.log(wrap(interactiveOnly));
console.log("\nblocked by a portalled root (" + String(hasPortal.length) + ")");
console.log(wrap(hasPortal));
if (both.length > 0) {
  console.log("\nblocked by both (" + String(both.length) + ")");
  console.log(wrap(both));
}

// The components that most need the option are the ones used inline. Printing
// them separately answers the question the list is usually asked for.
const INLINE = [
  "kbd",
  "badge",
  "spinner",
  "skeleton",
  "separator",
  "progress",
  "meter",
  "rating",
  "toggle",
  "icon-button",
  "label",
  "avatar",
];
console.log("\ninline components in that set");
for (const name of INLINE) {
  const state = ready.includes(name)
    ? "ready"
    : hasSlot.includes(name)
      ? "slot"
      : hasPortal.includes(name)
        ? "portal"
        : both.includes(name)
          ? "slot + portal"
          : "not a component";
  console.log("  " + name.padEnd(14) + state);
}
