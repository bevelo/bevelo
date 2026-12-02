#!/usr/bin/env node
// The dnd-kit migration codemod.
//
// A host that moves from dnd-kit to this engine should not do it by hand: large codebases often import 20
// distinct symbols, and a hand migration gets 80% of them and then leaves a host half on each library. This
// rewrites the imports and the handful of call shapes that changed, and it *reports* what it cannot rewrite
// instead of silently dropping it - a codemod that quietly deletes a keyboard sensor is how a keyboard user
// loses drag entirely.
//
// Run against a checkout (it edits in place; use --dry to list the changes):
//   node scripts/codemod-dnd-kit.mjs /path/to/repo [--dry] [--verify] [--include packages/collection-view]
//
// What it maps:
//   @dnd-kit/core       DndContext, useDraggable, useDroppable, DragOverlay, useSensor, useSensors, useDndMonitor,
//                       closestCenter, closestCorners, rectIntersection, pointerWithin, KeyboardSensor,
//                       DragStartEvent, DragMoveEvent, DragOverEvent, DragEndEvent, DragCancelEvent,
//                       DraggableAttributes, DraggableSyntheticListeners, SensorDescriptor, SensorOptions,
//                       Over, UniqueIdentifier, Collision, ClientRect, DropAnimation, AnimateLayoutChanges,
//                       defaultAnimateLayoutChanges  ->  @bevelo/react-compat/dnd-kit (same names)
//   @dnd-kit/sortable   useSortable, SortableContext  ->  @bevelo/react-compat/dnd-kit
//                       arrayMove                     ->  @bevelo/dnd
//                       verticalListSortingStrategy, horizontalListSortingStrategy, rectSortingStrategy,
//                       sortableKeyboardCoordinates   ->  @bevelo/react-compat/dnd-kit when the identifier is
//                                                         still referenced (they are accepted-and-ignored
//                                                         tokens); dropped only when the rewrite left nothing
//                                                         using them
//   @dnd-kit/utilities  CSS.Transform.toString(v)      ->  transformCss(v), and the transformCss import is
//                                                         EMITTED from @bevelo/dnd - the old version deleted
//                                                         the CSS import and left the identifier unresolved
//
//   any drag event      X.active.data.current / X.over.data.current  ->  X.active.data / X.over.data
//                       (dnd-kit wraps a host's value as {current}; the bridge publishes the bag itself). Only
//                       a receiver the file itself typed as a drag event is rewritten - see "left for the
//                       host" below, and note that dnd-kit's own Active/DroppableContainer keep the wrapper.
//   DndContext          measuring={...}  ->  deleted: the engine measures every registered node per frame, so
//                       the prop is accepted and ignored - dead weight exactly like a strategy prop. The
//                       MeasuringStrategy import goes with it when the deletion left nothing using it.
//
// What it reports and leaves alone: a symbol with no compat equivalent (CollisionDetection is the common one:
// its argument shape is dnd-kit's, not the engine's CollisionInput) stays on its @dnd-kit import and is listed
// under "unknown symbols" for a human. A sensor class is listed under "needs a human decision" with the prop
// that replaces it. The event payloads the engine does not publish are reported under "left for the host",
// because only the host can say what each one means there:
//
//   data.current        a read whose receiver the file did not type as a drag event. dnd-kit's Active and
//                       DroppableContainer keep the {current} wrapper, so an unwrap there would read
//                       undefined at runtime: the codemod reports it rather than guessing.
//   activatorEvent      the DOM event that started the drag is the pointer tracker's, and the bridge forwards
//   collisions          none of it; the strategy answers one candidate and the controller keeps that answer.
//   .active.rect        the event carries no rect: use useDroppable().rect for the target, or the node's box.
//   .over.rect
//   measuring: {...}    a measuring passed as an object property (a prop spread) instead of an attribute; the
//                       codemod cannot tell whether that bag is spread only into a DndContext.
//
// --verify: the invariant that makes the dry run trustworthy, checked instead of promised. After computing the
// rewrite - in memory, before writing - every identifier the codemod emitted or kept must be imported exactly
// where it says it is, nothing it dropped may still be referenced, and neither new rewrite may be left
// half-applied: an event read still carrying .current, or a measuring prop still on a DndContext, fails the
// run just as an unresolved identifier does. A dry run that leaves one behind is the failure this flag exists
// to catch; `--verify` exits 1 and names the file and what is wrong.
//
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
  ["AutoScroll", "provided by the controller, not by a plugin"],
]);

/**
 * The event types the bridge publishes.
 *
 * A receiver the file itself annotated with one of these is safe to unwrap: the bridge hands a host the value
 * it registered, not dnd-kit's {current} wrapper.
 */
const EVENT_TYPES = [
  "DragStartEvent",
  "DragMoveEvent",
  "DragOverEvent",
  "DragEndEvent",
  "DragCancelEvent",
  "DndDragEvent",
  "DndMonitorEvent",
].join("|");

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

/** The 1-based line an offset sits on, so a report is readable against the file the host still has. */
function lineOf(source, index) {
  let line = 1;
  for (let at = 0; at < index; at += 1) if (source[at] === "\n") line += 1;
  return line;
}

/** An identifier, escaped for a RegExp. */
function escapeRe(text) {
  const special = "\\^$.*+?()[]{}|";
  let out = "";
  for (const char of text) out += special.includes(char) ? "\\" + char : char;
  return out;
}

/** The three characters that start a string, without writing a literal backtick in this file. */
const QUOTES = "\"'" + String.fromCharCode(96);

/**
 * The index just past the delimiter that closes the one at start, or -1.
 *
 * A scanner rather than a regex for the same reason codeOnlyText is one: a "}" inside a string or a comment
 * does not close a brace, and measuring is passed as a nested object literal.
 */
function closeOf(source, start) {
  const closers = { "{": "}", "(": ")", "[": "]" };
  const close = closers[source[start]];
  if (close === undefined) return -1;
  let depth = 0;
  let index = start;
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
    if (QUOTES.includes(char)) {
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
      continue;
    }
    if (char === source[start]) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  return -1;
}

/** The source with comments removed, strings kept: a type annotation like DragEndEvent["over"] needs its
 *  string literal, and codeOnlyText blanks it. */
function withoutComments(source) {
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
    if (QUOTES.includes(char)) {
      const quote = char;
      out += char;
      index += 1;
      while (index < source.length) {
        out += source[index];
        if (source[index] === "\\") {
          index += 1;
          if (index < source.length) out += source[index];
          index += 1;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

/**
 * The identifiers the file itself typed as a drag event, and as an event's own active/over.
 *
 * The data.current rewrite is only safe where the file says the receiver is a bridge event. dnd-kit's own
 * Active and DroppableContainer keep their data wrapped as {current}, and "container.data.current" inside a
 * custom CollisionDetection is that shape - dnd-kit's arguments, not the bridge's event. Unwrapping there
 * would read undefined at runtime, so a chain this function does not recognise is reported, never guessed.
 */
function dragBindings(source) {
  const code = codeOnlyText(source);
  const declared = withoutComments(source);
  const events = new Set();
  const ends = new Set();
  const eventType = "(?:" + EVENT_TYPES + ")";
  const eventEnd = new RegExp(
    "\\b([A-Za-z_$][\\w$]*)\\s*:\\s*" + eventType + "\\s*\\[\\s*[\"'](?:active|over)[\"']\\s*\\]",
    "g",
  );
  for (const match of declared.matchAll(eventEnd)) ends.add(match[1]);
  const eventValue = new RegExp("\\b([A-Za-z_$][\\w$]*)\\s*:\\s*" + eventType + "\\b", "g");
  for (const match of declared.matchAll(eventValue)) if (!ends.has(match[1])) events.add(match[1]);
  // A useDndMonitor handler is typed by the bridge's handler bag, so an unannotated parameter there is still
  // an event; one that was annotated already arrived above.
  for (const match of code.matchAll(/useDndMonitor\s*\(/g)) {
    const open = match.index + match[0].length - 1;
    const close = closeOf(code, open);
    if (close < 0) continue;
    const bag = code.slice(open, close);
    for (const handler of bag.matchAll(/onDrag(?:Start|Move|Over|End|Cancel)\s*:\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)/g)) {
      if (!ends.has(handler[1])) events.add(handler[1]);
    }
  }
  return { events, ends };
}

/**
 * Every ".data.current" read in a file, and whether its receiver is an event end.
 *
 * One classifier for the three things that need it: the rewrite, the honest report of what was left alone,
 * and --verify's check that no safe read survived. A second implementation would drift from the rewrite.
 */
function dataCurrentSites(source, bindings) {
  const sites = [];
  for (const match of source.matchAll(/(\??\.)\s*data\s*\.\s*current\b/g)) {
    const receiverText = source.slice(0, match.index);
    const named = /([A-Za-z_$][\w$]*)$/.exec(receiverText);
    const receiver = named === null ? "" : named[1];
    const owner =
      named === null ? null : /([A-Za-z_$][\w$]*)\s*\??\.\s*$/.exec(receiverText.slice(0, receiverText.length - receiver.length));
    const safe =
      named !== null &&
      (bindings.ends.has(receiver) ||
        ((receiver === "active" || receiver === "over") && owner !== null && bindings.events.has(owner[1])));
    sites.push({
      line: lineOf(source, match.index),
      receiver: receiver === "" ? "expression" : receiver,
      start: match.index,
      end: match.index + match[0].length,
      chain: match[1],
      safe,
    });
  }
  return sites;
}

/** The (a) rewrite: dnd-kit wraps a registered value as {current}; the bridge publishes the bag itself. */
function rewriteDataCurrent(source, bindings, onRewrite) {
  let out = "";
  let cursor = 0;
  for (const site of dataCurrentSites(source, bindings)) {
    if (!site.safe) continue;
    out += source.slice(cursor, site.start) + site.chain + "data";
    cursor = site.end;
    onRewrite();
  }
  return out + source.slice(cursor);
}

/** The index just past the ">" that closes the opening tag starting at "from", or -1. */
function tagEndOf(source, from) {
  let depth = 0;
  let index = from;
  while (index < source.length) {
    const char = source[index];
    if (QUOTES.includes(char)) {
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
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === ">" && depth === 0) return index + 1;
    index += 1;
  }
  return -1;
}

/**
 * Deletes the measuring attribute from one opening tag.
 *
 * The whitespace before it goes too, so the tag keeps its shape instead of a hole where the prop was.
 */
function stripMeasuring(tag, onRemove) {
  let out = tag;
  for (;;) {
    const at = /\bmeasuring\s*=\s*\{/.exec(out);
    if (at === null) return out;
    const open = out.indexOf("{", at.index);
    const close = closeOf(out, open);
    if (close < 0) return out;
    onRemove(out.slice(open + 1, close - 1).trim());
    let start = at.index;
    while (start > 0 && /\s/.test(out[start - 1])) start -= 1;
    out = out.slice(0, start) + out.slice(close);
  }
}

/**
 * The (b) rewrite: "measuring" is accepted and ignored, so the prop is dead weight like a strategy prop.
 *
 * Only on a DndContext: another component can take a measuring prop of its own, and deleting that would be a
 * guess. Measuring passed through an object spread is not a JSX attribute at all, so it is reported instead.
 */
function dropMeasuringProps(source, onRemove) {
  let out = "";
  let cursor = 0;
  for (const match of source.matchAll(/<([A-Za-z][\w.$]*)/g)) {
    if (match[1] !== "DndContext" && !match[1].endsWith(".DndContext")) continue;
    const end = tagEndOf(source, match.index + match[0].length);
    if (end < 0) continue;
    const tag = source.slice(match.index, end);
    const cleaned = stripMeasuring(tag, onRemove);
    if (cleaned === tag) continue;
    out += source.slice(cursor, match.index) + cleaned;
    cursor = end;
  }
  return out + source.slice(cursor);
}

/** The event payloads the bridge does not publish, as the sites the host has to answer for. */
function payloadHoles(source, bindings) {
  const holes = [];
  const add = (index, kind, hint) => holes.push({ line: lineOf(source, index), kind, hint });
  const scan = (name, pattern, kind, hint) => {
    for (const match of source.matchAll(new RegExp(pattern.split("%N").join(escapeRe(name)), "g"))) {
      add(match.index, kind, hint);
    }
  };
  const activator = "the DOM event that started the drag is the pointer tracker's and the bridge forwards none of it: keep the start coordinates on the item's own data, or read the pointer in onDragStart";
  const collisions = "the strategy answers one candidate and the controller keeps that answer: read the target from over, or resolve it in the host";
  const rect = "the event carries no rect (the engine measures through its own cache): use useDroppable().rect for the target, or the node's own box";
  for (const name of bindings.events) {
    scan(name, "\\b%N\\s*\\??\\.\\s*activatorEvent\\b", "activatorEvent", activator);
    scan(name, "\\b%N\\s*\\??\\.\\s*collisions\\b", "collisions", collisions);
    scan(name, "\\b%N\\s*\\??\\.\\s*(?:active|over)\\s*\\??\\.\\s*rect\\b", "event.rect", rect);
  }
  for (const name of bindings.ends) {
    scan(name, "\\b%N\\s*\\??\\.\\s*rect\\b", "event.rect", rect);
  }
  return holes;
}

const report = { rewritten: 0, dropped: 0, unsupported: [], unknown: [], host: [], files: [], verify: [] };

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
  const bindings = dragBindings(before);
  const droppedNames = [];
  const removedMeasuring = [];
  let dataCurrentCount = 0;
  let measuringCount = 0;
  let introducedTransformCss = false;
  let callShapes = false;

  /** The call shapes and payloads that changed, applied to both the real text and the comparison copy. */
  const rewriteBody = (source, record) => {
    let out = source;
    if (out.includes("CSS.Transform.toString")) {
      out = out.replace(/CSS\.Transform\.toString\(/g, "transformCss(");
      if (record) {
        introducedTransformCss = true;
        callShapes = true;
      }
    }
    // A strategy prop becomes nothing: the plan is the strategy.
    if (/strategy=\{[^}]*\}/.test(out)) {
      out = out.replace(/\s*strategy=\{[^}]*\}/g, "");
      if (record) callShapes = true;
    }
    // (a) dnd-kit wraps a registered value as {current}; the bridge publishes the bag itself.
    out = rewriteDataCurrent(out, bindings, () => {
      if (record) dataCurrentCount += 1;
    });
    // (b) measuring is accepted and ignored, so the attribute is deleted like a strategy prop.
    out = dropMeasuringProps(out, (expression) => {
      if (!record) return;
      measuringCount += 1;
      removedMeasuring.push(expression);
    });
    return out;
  };
  const rewrittenText = rewriteBody(text, true);
  if (callShapes) notes.push("call shapes");
  if (dataCurrentCount > 0) notes.push("data.current");
  if (measuringCount > 0) notes.push("measuring prop");
  const rewrittenCode = rewriteBody(codeOnly, false);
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

  /** How many times an identifier appears in code (not comments, not strings). */
function countUses(source, name) {
  return (codeOnlyText(source).match(new RegExp("\\b" + escapeRe(name) + "\\b", "g")) ?? []).length;
}

/** Drops an import the rewrite left unused, and remembers the name for --verify. */
  const drop = (local) => {
    report.dropped += 1;
    if (local !== undefined) droppedNames.push(local);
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
          drop("CSS");
        }
        continue;
      }
      if (TOKENS.has(original)) {
        // Routed, not dropped, when the identifier survived the rewrite: a default parameter or a
        // coordinateGetter still names it, and the bridge exports every token as a no-op.
        if (usedIn(codeOnly, local)) compatValues.push(asValue);
        else drop(local);
        continue;
      }
      if (ENGINE.has(original)) {
        if (alreadyImported(codeOnly, local, "@bevelo/dnd")) drop(local);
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
      if (original === "MeasuringStrategy") {
        // The measuring prop is gone, so this name usually has no reader left. When it still has one
        // (a bag the host keeps for something else), the import stays and a human decides.
        if (usedIn(codeOnly, local)) {
          report.unsupported.push({
            file: relative(root, file),
            symbol: original,
            hint: "still referenced after the measuring prop left: the engine measures per frame, so the value has no reader - delete what builds it, and this import with it",
          });
          keep(family, isType, nameText);
        } else {
          drop(local);
        }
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
  if (introducedTransformCss && !alreadyImported(codeOnly, "transformCss", "@bevelo/dnd")) {
    engineValues.push("transformCss");
  }

  const unique = (list) => [...new Set(list)];
  const statements = [];
  if (compatValues.length > 0) statements.push("import { " + unique(compatValues).join(", ") + " } from \"@bevelo/react-compat/dnd-kit\";");
  if (compatTypes.length > 0) statements.push("import type { " + unique(compatTypes).join(", ") + " } from \"@bevelo/react-compat/dnd-kit\";");
  if (engineValues.length > 0) statements.push("import { " + unique(engineValues).join(", ") + " } from \"@bevelo/dnd\";");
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

  // What the rewrite deliberately left alone, reported against the file the host still has so the
  // report is readable before anyone opens the rewritten copy.
  const filePath = relative(root, file);
  // One entry per site: a line can name the same hole twice, and a report counts sites.
  const host = (kind, where, hint) => {
    if (report.host.some((entry) => entry.file === filePath && entry.kind === kind && entry.where === where)) return;
    report.host.push({ file: filePath, kind, where, hint });
  };
  for (const site of dataCurrentSites(before, bindings)) {
    if (site.safe) continue;
    host(
      "data.current",
      "line " + site.line + " (" + site.receiver + ")",
      "that receiver is not typed as an event end here. dnd-kit's Active and DroppableContainer keep the " +
        "{current} wrapper, so unwrapping it would read undefined at runtime: decide which shape it is " +
        "before dropping the wrapper (a bridge event end reads .data).",
    );
  }
  for (const hole of payloadHoles(before, bindings)) host(hole.kind, "line " + hole.line, hole.hint);
  // measuring passed as an object property (a prop spread) is not an attribute: deleting it would mean
  // guessing that the bag is spread only into a DndContext.
  for (const match of before.matchAll(/(?:^|[\s{,])measuring\s*:\s*\{/g)) {
    host(
      "measuring (property)",
      "line " + lineOf(before, match.index),
      "measuring passed through an object spread: delete the property by hand, the codemod cannot tell whether that object is spread only into a DndContext",
    );
  }
  // The prop was the bag's only reader: name the constant that is now dead, because the bridge accepts
  // the prop so nothing type-checks the value away.
  for (const expression of removedMeasuring) {
    if (!/^[A-Za-z_$][\w$]*$/.test(expression)) continue;
    // The declaration itself is the one reference left when the prop was its only reader.
    if (countUses(codeOnly, expression) > 1) continue;
    host(
      "measuring bag",
      "constant " + expression,
      "the measuring prop was that constant's only reader: delete it, and whatever it was built from",
    );
  }

  if (text !== before) {
    report.rewritten += 1;
    const entries = [];
    if (compatValues.length + compatTypes.length + engineValues.length > 0) entries.push("imports");
    if (introducedTransformCss) entries.push("CSS.Transform");
    if (notes.includes("call shapes")) entries.push("call shapes");
    if (notes.includes("data.current")) entries.push("data.current");
    if (notes.includes("measuring prop")) entries.push("measuring prop");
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
        const module = fromEngine ? "@bevelo/dnd" : "@bevelo/react-compat/dnd-kit";
        if (!alreadyImported(text, local, module)) {
          report.verify.push({ file: relative(root, file), problem: "emitted " + local + " without an import from " + module });
        }
      }
      // (a) and (b) are re-derived from the output: a site the classifier called safe must have been
      // rewritten, and no measuring attribute may survive on a DndContext.
      for (const site of dataCurrentSites(text, bindings)) {
        if (!site.safe) continue;
        report.verify.push({ file: relative(root, file), problem: "an event data still reads .current at line " + site.line });
      }
      if (dropMeasuringProps(text, () => {}) !== text) {
        report.verify.push({ file: relative(root, file), problem: "a measuring prop survived on a DndContext" });
      }
      // The other half of the promise: a dropped import must be unreferenced, not merely unused by the
      // rewrite that dropped it.
      for (const name of droppedNames) {
        if (!new RegExp("\\b" + escapeRe(name) + "\\b").test(stillUsed)) continue;
        report.verify.push({ file: relative(root, file), problem: "dropped " + name + " but the file still references it" });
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
if (report.host.length > 0) {
  console.log("");
  console.log("left for the host (" + report.host.length + "):");
  const kinds = new Map();
  for (const entry of report.host) {
    const bucket = kinds.get(entry.kind) ?? [];
    bucket.push(entry);
    kinds.set(entry.kind, bucket);
  }
  for (const [kind, entries] of kinds) {
    const places = entries.slice(0, 5).map((entry) => entry.file + " " + entry.where);
    const more = entries.length > 5 ? ", +" + (entries.length - 5) + " more" : "";
    console.log("  " + kind + " (" + entries.length + "): " + places.join(", ") + more);
    console.log("    " + entries[0].hint);
  }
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
