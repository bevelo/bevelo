// What a screen reader hears during a drag, derived from two states, and the attributes a
// drag handle carries. The DOM layer writes the text into a live region.
//
// @experimental — may change in any minor release.

import { rowsOf } from "./rows";
import type { DragState, Operation } from "./state";

export interface MessageContext {
  readonly label: string;
  /** How many ids travel, the primary included. */
  readonly count: number;
  readonly operation: Operation | null;
  /** 1-based position among the target's siblings. */
  readonly position: number;
  readonly total: number;
  /** The tree parent of the gap, or null at the root and in lists. */
  readonly parentLabel: string | null;
  /** The swap or link target, or null for a gap. */
  readonly targetLabel: string | null;
  readonly depth: number;
}

export interface DragMessages {
  lift(c: MessageContext): string;
  move(c: MessageContext): string;
  blocked(c: MessageContext): string;
  drop(c: MessageContext): string;
  cancel(c: MessageContext): string;
}

const VERB: Record<Operation, string> = { move: "moved", copy: "copied", swap: "swapped", link: "linked" };

function subject(c: MessageContext): string {
  return c.count > 1 ? c.label + " and " + (c.count - 1) + " more" : c.label;
}

function where(c: MessageContext): string {
  if (c.targetLabel !== null) return (c.operation === "swap" ? "with " : "onto ") + c.targetLabel;
  const into = c.parentLabel === null ? "" : "into " + c.parentLabel + ", ";
  const level = c.parentLabel === null && c.depth === 0 ? "" : ", level " + (c.depth + 1);
  return into + "position " + c.position + " of " + c.total + level;
}

/** English. */
export const defaultMessages: DragMessages = {
  lift: (c) => "Picked up " + subject(c) + ", position " + c.position + " of " + c.total + ".",
  move: (c) => subject(c) + ", " + VERB[c.operation ?? "move"] + " " + where(c) + ".",
  blocked: (c) => subject(c) + " cannot be dropped here.",
  drop: (c) => subject(c) + " dropped, " + VERB[c.operation ?? "move"] + " " + where(c) + ".",
  cancel: (c) => "Drag cancelled. " + subject(c) + " returned to its starting position.",
};

export const keyboardInstructions =
  "Press space to lift. Arrow keys move, Alt copies, space drops, escape cancels.";

type Dragging = Extract<DragState, { readonly phase: "dragging" }>;

/** One message for a state change, or undefined when nothing a listener can notice changed. */
export function announcement(
  prev: DragState,
  next: DragState,
  messages: DragMessages,
  label: (key: string) => string,
): string | undefined {
  if (next.phase === "dragging") {
    if (prev.phase !== "dragging") return messages.lift(contextOf(next, label));
    if (prev.target === next.target && prev.operation === next.operation) return undefined;
    return (next.target === null ? messages.blocked : messages.move)(contextOf(next, label));
  }
  if (next.phase !== "dropping" || prev.phase !== "dragging") return undefined;
  return (next.result === null ? messages.cancel : messages.drop)(contextOf(prev, label));
}

function contextOf(state: Dragging, label: (key: string) => string): MessageContext {
  const { source, target, operation, layout } = state;
  const zoneId = target?.zoneId ?? source.zoneId;
  const zone = layout.zones.find((z) => z.id === zoneId);
  const tree = zone?.kind === "tree" ? zone : undefined;
  const carried = new Set(target === null ? [] : source.carried);
  const parentId = target?.kind === "gap" ? target.placement.parentId : null;
  // With no target, the primary's position among its own siblings. A gap counts as one
  // more sibling, at the row it opens before; an item is where it is.
  let at = zone?.track.indexOf(target?.kind === "item" ? target.key : source.primary) ?? 0;
  let depth = tree?.depthOf(target?.kind === "item" ? target.key : source.primary) ?? 0;
  let extra = 0;
  if (zone !== undefined && target?.kind === "gap") {
    const rows = rowsOf(zone.track, carried);
    at = target.index < rows.count ? rows.index(target.index) : zone.track.count;
    depth = target.depth;
    extra = 1;
  }
  let position = 1;
  let total = 1;
  if (tree !== undefined) {
    ({ position, total } = tree.outline.siblings(tree, at, depth, carried));
  } else if (zone !== undefined) {
    const rows = rowsOf(zone.track, carried);
    position = rows.rankOf(at) + 1;
    total = rows.count;
  }
  return {
    label: label(source.primary),
    count: source.ids.length,
    operation,
    position,
    total: total + extra,
    parentLabel: tree !== undefined && parentId !== null ? label(parentId) : null,
    targetLabel: target?.kind === "item" ? label(target.key) : null,
    depth: target?.kind === "gap" ? target.depth : 0,
  };
}

/** role, tabindex, aria-roledescription, aria-describedby, and aria-pressed while lifted. */
export function handleAttributes(state: DragState, key: string, instructionsId: string): Readonly<Record<string, string>> {
  return {
    role: "button",
    tabindex: "0",
    "aria-roledescription": "draggable",
    "aria-describedby": instructionsId,
    "aria-pressed": String(state.phase === "dragging" && state.source.carried.includes(key)),
  };
}
