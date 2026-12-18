// What a screen reader hears during a drag, derived from two states, and the attributes a
// drag handle carries. The DOM layer writes the text into a live region.
//
// @experimental — may change in any minor release.

import { rowsFor } from "./rows";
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
  const zone = layout.zones.find((z) => z.id === (target ?? source).zoneId);
  const item = target?.kind === "item" ? target.key : null;
  const gap = target?.kind === "gap" ? target : null;
  let position = 1;
  let total = 1;
  let parentLabel: string | null = null;
  if (zone !== undefined) {
    // With no target, the primary's position among its own siblings. A gap counts as one
    // more sibling, at the row it opens before; an item is where it is.
    const { track } = zone;
    const carried = new Set(target === null ? [] : source.carried);
    const rows = rowsFor(track, carried);
    const at = gap === null ? track.indexOf(item ?? source.primary) : gap.index < rows.count ? rows.index(gap.index) : track.count;
    if (zone.kind === "tree") {
      ({ position, total } = zone.outline.siblings(zone, at, gap?.depth ?? zone.depthOf(item ?? source.primary), carried));
      const parent = gap?.placement.parentId;
      if (parent != null) parentLabel = label(parent);
    } else {
      position = rows.rankOf(at) + 1;
      total = rows.count;
    }
    if (gap !== null) total += 1;
  }
  return {
    label: label(source.primary),
    count: source.ids.length,
    operation,
    position,
    total,
    parentLabel,
    targetLabel: item === null ? null : label(item),
    depth: gap?.depth ?? 0,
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
