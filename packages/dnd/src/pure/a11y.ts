// What a screen reader hears during a drag, derived from two states, and the attributes a
// drag handle carries. The DOM layer writes the text into a live region.
//
// @experimental — may change in any minor release.

import { rowsOf } from "./rows";
import type { DragState, DropTarget, Operation, Zone } from "./state";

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
    const context = contextOf(next, label);
    return next.target === null ? messages.blocked(context) : messages.move(context);
  }
  if (next.phase === "dropping" && prev.phase === "dragging") {
    const context = contextOf(prev, label);
    return next.result === null ? messages.cancel(context) : messages.drop(context);
  }
  return undefined;
}

function contextOf(state: Dragging, label: (key: string) => string): MessageContext {
  const { source, target, operation, layout } = state;
  const base = {
    label: label(source.primary),
    count: source.ids.length,
    operation,
    parentLabel: null,
    targetLabel: null,
    depth: 0,
  };
  const zone = target === null ? undefined : layout.zones.find((z) => z.id === target.zoneId);
  if (target === null || zone === undefined) return { ...base, ...homePosition(state) };
  if (target.kind === "item") return { ...base, targetLabel: label(target.key), ...siblingPosition(state, zone, target) };
  const parentId = target.placement.parentId;
  return {
    ...base,
    parentLabel: zone.kind === "tree" && parentId !== null ? label(parentId) : null,
    depth: target.depth,
    ...siblingPosition(state, zone, target),
  };
}

/** The primary's position among its own siblings. */
function homePosition(state: Dragging): { position: number; total: number } {
  const zone = state.layout.zones.find((z) => z.id === state.source.zoneId);
  if (zone === undefined) return { position: 1, total: 1 };
  const index = zone.track.indexOf(state.source.primary);
  return positionAmong(zone, index, zone.kind === "tree" ? zone.depthOf(state.source.primary) : 0, new Set());
}

/** Where the target sits among its siblings, with the carried rows removed. */
function siblingPosition(state: Dragging, zone: Zone, target: DropTarget): { position: number; total: number } {
  const carried = new Set(state.source.carried);
  const rows = rowsOf(zone.track, carried);
  if (target.kind === "item") return positionAmong(zone, target.index, depthIn(zone, target.key), carried);
  const at = target.index < rows.count ? rows.index(target.index) : zone.track.count;
  const { position, total } = positionAmong(zone, at, target.depth, carried);
  return { position, total: total + 1 };
}

function depthIn(zone: Zone, key: string): number {
  return zone.kind === "tree" ? zone.depthOf(key) : 0;
}

/** 1-based position of track index `at` among non-carried siblings at `depth`, and their count. */
function positionAmong(
  zone: Zone,
  at: number,
  depth: number,
  carried: ReadonlySet<string>,
): { position: number; total: number } {
  const { track } = zone;
  let before = 0;
  for (let row = at - 1; row >= 0; row -= 1) {
    const key = track.keyAt(row);
    if (carried.has(key)) continue;
    const d = depthIn(zone, key);
    if (d < depth) break;
    if (d === depth) before += 1;
  }
  let after = 0;
  for (let row = at; row < track.count; row += 1) {
    const key = track.keyAt(row);
    if (carried.has(key)) continue;
    const d = depthIn(zone, key);
    if (d < depth) break;
    if (d === depth) after += 1;
  }
  return { position: before + 1, total: before + after };
}

/** role, tabindex, aria-roledescription, aria-describedby, and aria-pressed while lifted. */
export function handleAttributes(state: DragState, key: string, instructionsId: string): Readonly<Record<string, string>> {
  const lifted = state.phase === "dragging" && state.source.carried.includes(key);
  return {
    role: "button",
    tabindex: "0",
    "aria-roledescription": "draggable",
    "aria-describedby": instructionsId,
    "aria-pressed": lifted ? "true" : "false",
  };
}
