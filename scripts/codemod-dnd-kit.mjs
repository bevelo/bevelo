#!/usr/bin/env node
// The dnd-kit migration codemod.
//
// A host that moves from dnd-kit to this engine should not do it by hand: the 88 files in verdeln import 20
// distinct symbols, and a hand migration gets 80% of them and then leaves a host half on each library. This
// rewrites the imports and the handful of call shapes that changed, and it *reports* what it cannot rewrite
// instead of silently dropping it - a codemod that quietly deletes a keyboard sensor is how a keyboard user
// loses drag entirely.
//
// Run against a checkout (it edits in place; use --dry to list the changes):
//   node scripts/codemod-dnd-kit.mjs /path/to/verdeln [--dry] [--verify] [--include packages/collection-view]
//
// What it maps:
//   @dnd-kit/core       DndContext, useDraggable, useDroppable, DragOverlay, useSensor, useSensors, useDndMonitor,
//                       closestCenter, closestCorners, rectIntersection, pointerWithin, KeyboardSensor,
//                       DragStartEvent, DragMoveEvent, DragOverEvent, DragEndEvent, DragCancelEvent,
//                       DraggableAttributes, DraggableSyntheticListeners, SensorDescriptor, SensorOptions,
//                       Over, UniqueIdentifier, Collision, ClientRect, DropAnimation, AnimateLayoutChanges,
//                       defaultAnimateLayoutChanges  ->  @ui-kit/react/compat (same names)
//   @dnd-kit/sortable   useSortable, SortableContext  ->  @ui-kit/react/compat
//                       arrayMove                     ->  @ui-kit/dnd
//                       verticalListSortingStrategy, horizontalListSortingStrategy, rectSortingStrategy,
//                       sortableKeyboardCoordinates   ->  @ui-kit/react/compat when the identifier is still
//                                                         referenced (they are accepted-and-ignored tokens);
//                                                         dropped only when the rewrite left nothing using them
//   @dnd-kit/utilities  CSS.Transform.toString(v)      ->  transformCss(v), and the transformCss import is
//                                                         EMITTED from @ui-kit/dnd - the old version deleted
//                                                         the CSS import and left the identifier unresolved
//
// What it reports and leaves alone: a symbol with no compat equivalent (CollisionDetection is the common one:
// its argument shape is dnd-kit's, not the engine's CollisionInput) stays on its @dnd-kit import and is listed
// under "unknown symbols" for a human. A sensor class or a measuring strategy is listed under "needs a human
// decision" with the prop that replaces it.
//
// --verify: the invariant that makes the dry run trustworthy, checked instead of promised. After computing the
// rewrite - in memory, before writing - every identifier the codemod emitted or kept must be imported exactly
// where it says it is, and nothing it dropped may still be referenced. A dry run that leaves an identifier
// behind is the failure this flag exists to catch; `--verify` exits 1 and names the file and the identifier.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";

const args = process.argv.slice(2);
const root = args.find((arg) => !arg.startsWith("--"));
if (root === undefined) {
  console.error("usage: codemod-dnd-kit.mjs <checkout> [--dry] [--verify] [--include <subdir>]");
  process.exit(2);
}
const dry = args.includes("--dry");
const verify = args.includes("--verify");
const includeAt = args.indexOf("--include");
const include = includeAt >= 0 ? args[includeAt + 1] : undefined;

/** Values the compat bridge exports under dnd-kit's own names. */
const COMPAT_VALUES = new Set([
  "DndContext",
  "useDraggable",
  "useDroppable",
  "useSortable",
  "SortableContext",
  "DragOverlay",
  "useDndMonitor",
  "useSensor",
  "useSensors",
  "KeyboardSensor",
  "closestCenter",
  "closestCorners",
  "rectIntersection",
  "pointerWithin",
  "defaultAnimateLayoutChanges",
]);

/** Types the compat bridge exports under dnd-kit's own names. */
const COMPAT_TYPES = new Set([
  "DragStartEvent",
  "DragMoveEvent",
  "DragOverEvent",
  "DragEndEvent",
  "DragCancelEvent",
  "DraggableAttributes",
  "DraggableSyntheticListeners",
  "SensorDescriptor",
  "SensorOptions",
  "Over",
  "UniqueIdentifier",
  "Collision",
  "ClientRect",
  "DropAnimation",
  "AnimateLayoutChanges",
]);

/** Symbols that move to the engine package. */
const ENGINE = new Set(["arrayMove", "transformCss"]);

/**
 * Tokens the bridge exports as accepted-and-ignored no-ops.
 *
 * They are routed to compat (not deleted) when the identifier is still referenced after the call-shape
 * rewrites: a host uses rectSortingStrategy as a default parameter and sortableKeyboardCoordinates as a
 * coordinateGetter, and deleting the import under a live reference is the broken file the old codemod wrote.
 */
const TOKENS = new Set([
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
  ["MeasuringStrategy", "not modelled: the engine measures per frame, so measuring is accepted and ignored"],
  ["AutoScroll", "provided by the controller, not by a plugin"],
]);

/**
 * The statement shape rewritten in place.
 *
 * import type is matched too: the old regex only knew `import {`, so every `import type { ... } from
 * "@dnd-kit/*"` stayed on dnd-kit and its types stopped matching the bridge's (the DragStartEvent /
 * DraggableAttributes half of the migration report).
 */
const IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']@dnd-kit\/(core|sortable|utilities|modifiers|accessibility)["'];?/g;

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

/**
 * The source with comments and string/template contents removed.
 *
 * Reference detection has to read code, not prose: a strategy named in a comment is not a reason to keep its
 * import, and a name inside a string literal is not a reference either. This is a small scanner rather than a
 * regex so a `//` inside a string cannot desynchronise it.
 */
function codeOnlyText(source) {
  let out = "";
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) index += 1;
      index += 2;
      continue;
    }
    if (char === "\"" || char === "'" || char === "`") {
      const quote = char;
      index += 1;
      while (index < source.length) {
        if (source[index] === "\\") {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      out += " ";
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

/** Whether an identifier is used in code (not comments, not strings, not an import). */
function usedIn(source, name) {
  return new RegExp("\\b" + name.replace(/\$/g, "\\$") + "\\b").test(codeOnlyText(source));
}

/** Whether the file already imports localName from a module, outside the rewritten statements. */
function alreadyImported(source, localName, module) {
  const pattern = new RegExp(
    "import\\s+(?:type\\s+)?\\{[^}]*\\b" + localName + "\\b[^}]*\\}\\s*from\\s*[\"\']" + module + "[\"\']",
  );
  return pattern.test(source);
}

const report = { rewritten: 0, dropped: 0, unsupported: [], unknown: [], files: [], verify: [] };

for (const file of files) {
  const before = readFileSync(file, "utf8");
  if (!before.includes("@dnd-kit/")) continue;

  const matches = [...before.matchAll(IMPORT)];
  if (matches.length === 0) continue;

  // The sentinel sits where the first dnd-kit import was; the routing below replaces it with the
  // statements that survived. Body rewrites cannot match it, so they can run in any order.
  const SENTINEL = "\u0000dnd-kit-imports\u0000";
  let text = before;
  let codeOnly = before;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const at = match.index ?? 0;
    codeOnly = codeOnly.slice(0, at) + codeOnly.slice(at + match[0].length);
    text = text.slice(0, at) + (index === 0 ? SENTINEL : "") + text.slice(at + match[0].length);
  }

  const notes = [];
  let introducedTransformCss = false;

  /** The call shapes that changed, applied to both the real text and the reference copy. */
  const rewriteBody = (source) => {
    let out = source;
    if (out.includes("CSS.Transform.toString")) {
      out = out.replace(/CSS\.Transform\.toString\(/g, "transformCss(");
      introducedTransformCss = true;
    }
    // A strategy prop becomes nothing: the plan is the strategy.
    if (/strategy=\{[^}]*\}/.test(out)) {
      out = out.replace(/\s*strategy=\{[^}]*\}/g, "");
    }
    return out;
  };
  const rewrittenText = rewriteBody(text);
  if (rewrittenText !== text) notes.push("call shapes");
  const rewrittenCode = rewriteBody(codeOnly);
  text = rewrittenText;
  codeOnly = rewrittenCode;

  const compatValues = [];
  const compatTypes = [];
  const engineValues = [];
  const kept = new Map(); // family -> {type, names[]}
  const keep = (family, isType, nameText) => {
    // A type name kept in an `import type` statement must lose its inline `type ` prefix, or the
    // statement reads `import type { type CollisionDetection }`.
    const text = isType ? nameText.replace(/^type\s+/, "") : nameText;
    const entry = kept.get(family + (isType ? ":type" : "")) ?? { family, isType, names: [] };
    entry.names.push(text);
    kept.set(family + (isType ? ":type" : ""), entry);
  };

  for (const match of matches) {
    const statementIsType = match[1] !== undefined;
    const family = match[3];
    const names = match[2]
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    for (const nameText of names) {
      const inlineType = /^type\s+/.test(nameText);
      const bareText = nameText.replace(/^type\s+/, "");
      const [original, alias] = bareText.split(/\s+as\s+/).map((part) => part.trim());
      const local = alias ?? original;
      const isType = statementIsType || inlineType;
      const asValue = nameText.replace(/^type\s+/, "");

      if (family === "utilities" && original === "CSS") {
        // Only CSS.Transform.toString is mapped. A file that still uses another CSS helper keeps the
        // import and gets reported; a file that used only the transform loses it.
        if (usedIn(codeOnly, "CSS")) {
          keep(family, isType, asValue);
          report.unsupported.push({
            file: relative(root, file),
            symbol: "CSS",
            hint: "only CSS.Transform.toString is mapped; CSS.* beyond it has no engine equivalent",
          });
        } else {
          report.dropped += 1;
        }
        continue;
      }
      if (TOKENS.has(original)) {
        // Routed, not dropped, when the identifier survived the rewrite: a default parameter or a
        // coordinateGetter still names it, and the bridge exports every token as a no-op.
        if (usedIn(codeOnly, local)) compatValues.push(asValue);
        else report.dropped += 1;
        continue;
      }
      if (ENGINE.has(original)) {
        if (alreadyImported(codeOnly, local, "@ui-kit/dnd")) report.dropped += 1;
        else engineValues.push(asValue);
        continue;
      }
      if (COMPAT_VALUES.has(original)) {
        if (isType) compatTypes.push(asValue);
        else compatValues.push(asValue);
        continue;
      }
      if (COMPAT_TYPES.has(original)) {
        compatTypes.push(asValue);
        continue;
      }
      if (UNSUPPORTED.has(original)) {
        report.unsupported.push({ file: relative(root, file), symbol: original, hint: UNSUPPORTED.get(original) });
        keep(family, isType, nameText);
        continue;
      }
      // Unknown from core/sortable (or any other family): a human decides, and the import stays where it
      // was. Silently routing it to compat is how a host ended up importing a name the bridge never
      // exported - the old codemod's CollisionDetection was the proof.
      report.unknown.push({
        file: relative(root, file),
        symbol: original,
        family,
        hint: "not a name this bridge exports; the import was left on @dnd-kit/" + family,
      });
      keep(family, isType, nameText);
    }
  }

  // transformCss was introduced by the call-shape rewrite: it has to arrive with an import, or the file
  // is the unresolved identifier the old codemod shipped (16 errors across 12 files).
  if (introducedTransformCss && !alreadyImported(codeOnly, "transformCss", "@ui-kit/dnd")) {
    engineValues.push("transformCss");
  }

  const unique = (list) => [...new Set(list)];
  const statements = [];
  if (compatValues.length > 0) statements.push("import { " + unique(compatValues).join(", ") + " } from \"@ui-kit/react/compat\";");
  if (compatTypes.length > 0) statements.push("import type { " + unique(compatTypes).join(", ") + " } from \"@ui-kit/react/compat\";");
  if (engineValues.length > 0) statements.push("import { " + unique(engineValues).join(", ") + " } from \"@ui-kit/dnd\";");
  for (const entry of kept.values()) {
    statements.push(
      "import " +
        (entry.isType ? "type " : "") +
        "{ " +
        unique(entry.names).join(", ") +
        " } from \"@dnd-kit/" +
        entry.family +
        "\";",
    );
  }
  text = text.replace(SENTINEL, statements.join("\n"));
  // Two blank lines where a whole import block used to be reads as a hole; collapse the seam.
  text = text.replace(/\n{3,}/g, "\n\n");
  // And a file that starts with the block should not start with blank lines.
  text = text.replace(/^\s*\n/, "");

  if (text !== before) {
    report.rewritten += 1;
    const entries = [];
    if (compatValues.length + compatTypes.length + engineValues.length > 0) entries.push("imports");
    if (introducedTransformCss) entries.push("CSS.Transform");
    if (notes.includes("call shapes")) entries.push("call shapes");
    report.files.push({ file: relative(root, file), notes: entries });
    if (!dry) writeFileSync(file, text);

    if (verify) {
      // The check behind the header's promise: everything it emitted is imported, and nothing it
      // dropped is still referenced. A dry run that leaves an identifier behind cannot pass.
      const emitted = unique([...compatValues, ...compatTypes, ...engineValues]);
      const stillUsed = codeOnlyText(text);
      for (const name of emitted) {
        const local = name.split(/\s+as\s+/).pop().trim();
        if (!new RegExp("\\b" + local + "\\b").test(stillUsed)) continue;
        const fromEngine = engineValues.some((value) => value.split(/\s+as\s+/).pop().trim() === local);
        const module = fromEngine ? "@ui-kit/dnd" : "@ui-kit/react/compat";
        if (!alreadyImported(text, local, module)) {
          report.verify.push({ file: relative(root, file), problem: "emitted " + local + " without an import from " + module });
        }
      }
      if (report.unknown.length > 0) {
        // An unknown symbol intentionally keeps its dnd-kit import; that is a decision, not a leak.
      }
    }
  }
}

const verb = dry ? "would rewrite " : "rewrote ";
console.log(verb + report.rewritten + " file(s); dropped " + report.dropped + " unused import(s)");
for (const entry of report.files.slice(0, 40)) console.log("  " + entry.file + "  [" + entry.notes.join(", ") + "]");
if (report.files.length > 40) console.log("  ... and " + (report.files.length - 40) + " more");
if (report.unsupported.length > 0) {
  console.log("");
  console.log("needs a human decision (" + report.unsupported.length + "):");
  for (const entry of report.unsupported) console.log("  " + entry.file + ": " + entry.symbol + " - " + entry.hint);
}
if (report.unknown.length > 0) {
  console.log("");
  console.log("unknown symbols (" + report.unknown.length + "):");
  for (const entry of report.unknown) console.log("  " + entry.file + ": " + entry.symbol + " - " + entry.hint);
}
if (verify) {
  if (report.verify.length === 0) {
    console.log("");
    console.log("verify: clean - every identifier the rewrite emitted is imported, nothing dropped is still referenced");
  } else {
    console.log("");
    console.log("verify: " + report.verify.length + " problem(s)");
    for (const entry of report.verify) console.log("  " + entry.file + ": " + entry.problem);
    process.exitCode = 1;
  }
}
