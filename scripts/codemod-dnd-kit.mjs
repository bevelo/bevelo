#!/usr/bin/env node
// The dnd-kit migration codemod.
//
// A host that moves from dnd-kit to this engine should not do it by hand: the 88 files in verdeln import 20
// distinct symbols, and a hand migration gets 80% of them and then leaves a host half on each library. This
// rewrites the imports and the handful of call shapes that changed, and it *reports* what it cannot rewrite
// instead of silently dropping it — a codemod that quietly deletes a keyboard sensor is how a keyboard user
// loses drag entirely.
//
// Run against a checkout (it edits in place; use --dry to list the changes):
//   node scripts/codemod-dnd-kit.mjs /path/to/verdeln [--dry] [--include packages/collection-view]
//
// What it maps:
//   @dnd-kit/core       DndContext, useDraggable, useDroppable, DragOverlay, closestCenter, rectIntersection,
//                       pointerWithin, closestCorners, DragStartEvent, DragMoveEvent, DragEndEvent,
//                       DraggableAttributes  →  @ui-kit/react/compat (same names)
//   @dnd-kit/sortable   useSortable, SortableContext  →  @ui-kit/react/compat
//                       arrayMove                     →  @ui-kit/dnd
//                       verticalListSortingStrategy, rectSortingStrategy, sortableKeyboardCoordinates
//                                                    →  removed (the plan decides; the strategy is the engine)
//   @dnd-kit/utilities  CSS.Transform.toString(v)      →  transformCss(v)  from @ui-kit/dnd

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";

const args = process.argv.slice(2);
const root = args.find((arg) => !arg.startsWith("--"));
if (root === undefined) {
  console.error("usage: codemod-dnd-kit.mjs <checkout> [--dry] [--include <subdir>]");
  process.exit(2);
}
const dry = args.includes("--dry");
const includeAt = args.indexOf("--include");
const include = includeAt >= 0 ? args[includeAt + 1] : undefined;

/** Symbols the compat bridge provides under dnd-kit's own names. */
const COMPAT_CORE = new Set([
  "DndContext",
  "useDraggable",
  "useDroppable",
  "DragOverlay",
  "closestCenter",
  "rectIntersection",
  "pointerWithin",
  "closestCorners",
  "DragStartEvent",
  "DragMoveEvent",
  "DragEndEvent",
  "DraggableAttributes",
  "DndDragEvent",
  "SortableContext",
  "useSortable",
  "CollisionName",
]);
/** Symbols that move to the engine package. */
const ENGINE = new Set(["arrayMove", "transformCss"]);
/** Symbols that disappear: the plan replaces the strategy, so the import goes with it. */
const DROPPED = new Set([
  "verticalListSortingStrategy",
  "horizontalListSortingStrategy",
  "rectSortingStrategy",
  "sortableKeyboardCoordinates",
]);
/** Symbols with no equivalent yet: reported, never rewritten. */
const UNSUPPORTED = new Map([
  ["MouseSensor", "use the DndContext activation prop instead"],
  ["TouchSensor", "use the DndContext activation prop instead"],
  ["PointerSensor", "use the DndContext activation prop instead"],
  ["KeyboardSensor", "pass sensors={{ keyboard: true }} on DndContext"],
  ["MeasuringStrategy", "not modelled: the engine measures per frame"],
  ["AutoScroll", "provided by the controller, not by a plugin"],
  ["useDndMonitor", "use DndContext's onDrag* props"],
]);

const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // A checkout can contain agent worktrees and build outputs inside it; walking those would report
      // a hundred phantom migrations that are not the codebase.
      if (
        ["node_modules", "dist", "build", ".git", ".next", ".claude", ".turbo", "coverage"].includes(entry.name)
      ) {
        continue;
      }
      walk(full);
      continue;
    }
    if (![".ts", ".tsx"].includes(extname(entry.name))) continue;
    if (entry.name.includes(".test.") || entry.name.includes(".spec.")) continue;
    if (include !== undefined && !relative(root, full).startsWith(include)) continue;
    files.push(full);
  }
};
walk(root);

const report = { rewritten: 0, dropped: 0, unsupported: [], files: [] };

for (const file of files) {
  const before = readFileSync(file, "utf8");
  if (!before.includes("@dnd-kit/")) continue;
  let text = before;
  const notes = [];

  // One import statement at a time: split the braces, route each symbol, drop the ones the engine replaces.
  text = text.replace(
    /import\s*\{([^}]*)\}\s*from\s*"@dnd-kit\/(core|sortable|utilities)";?/g,
    (statement, body, family) => {
      const names = body
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "");
      const compat = [];
      const engine = [];
      const kept = [];
      for (const name of names) {
        const bare = name.replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
        if (DROPPED.has(bare)) {
          report.dropped += 1;
          continue;
        }
        if (UNSUPPORTED.has(bare)) {
          report.unsupported.push({ file: relative(root, file), symbol: bare, hint: UNSUPPORTED.get(bare) });
          kept.push(name);
          continue;
        }
        if (ENGINE.has(bare)) {
          engine.push(name);
          continue;
        }
        if (COMPAT_CORE.has(bare) || family === "core" || family === "sortable") {
          compat.push(name);
          continue;
        }
        kept.push(name);
      }
      const lines = [];
      if (compat.length > 0) lines.push("import { " + compat.join(", ") + ' } from "@ui-kit/react/compat";');
      if (engine.length > 0) lines.push("import { " + engine.join(", ") + ' } from "@ui-kit/dnd";');
      if (kept.length > 0) lines.push("import { " + kept.join(", ") + ' } from "@dnd-kit/' + family + '";');
      notes.push("imports");
      return lines.join("\n");
    },
  );

  // The utilities call shape: CSS.Transform.toString(value) is transformCss(value).
  if (text.includes("CSS.Transform.toString")) {
    text = text.replace(/CSS\.Transform\.toString\(/g, "transformCss(");
    text = text.replace(/^import\s*\{\s*CSS\s*\}\s*from\s*"@dnd-kit\/utilities";?$/gm, "");
    notes.push("CSS.Transform");
  }
  // A strategy prop becomes nothing: the plan is the strategy.
  if (/strategy=\{[^}]*\}/.test(text)) {
    text = text.replace(/\s*strategy=\{[^}]*\}/g, "");
    notes.push("strategy prop");
  }

  if (text !== before) {
    report.rewritten += 1;
    report.files.push({ file: relative(root, file), notes });
    if (!dry) writeFileSync(file, text);
  }
}

console.log((dry ? "would rewrite " : "rewrote ") + report.rewritten + " file(s); dropped " + report.dropped + " strategy import(s)");
for (const entry of report.files.slice(0, 40)) console.log("  " + entry.file + "  [" + entry.notes.join(", ") + "]");
if (report.files.length > 40) console.log("  ... and " + (report.files.length - 40) + " more");
if (report.unsupported.length > 0) {
  console.log("");
  console.log("needs a human decision (" + report.unsupported.length + "):");
  for (const entry of report.unsupported) console.log("  " + entry.file + ": " + entry.symbol + " — " + entry.hint);
}
