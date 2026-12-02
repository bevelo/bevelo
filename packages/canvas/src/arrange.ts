// Z-order changes as new order keys for the moved elements only.
//
// The stack is the elements sorted by `order`. An arrange moves the selected elements within it and
// then gives each moved element one new key between its new neighbours. Elements that did not move
// keep their keys, so an arrange is one `order` write per moved element and never a renumbering.
//
// - "front" and "back" move the whole selection to the top or the bottom, keeping its own order.
// - "forward" and "backward" move each selected element one place past the nearest unselected
//   element above or below it. A run of selected elements moves together, so a selection that is
//   already on top stays where it is.
//
// @experimental — follows the tool layer; may change in any minor release.

import { orderBetween } from "./order";

/** The four z-order moves. */
export type ArrangeMode = "front" | "back" | "forward" | "backward";

/** An element of the stack: its id and its key. */
export interface StackEntry {
  readonly id: string;
  readonly order: string;
  /**
   * The highest key in the element's subtree, when it is a container whose members are painted
   * above it. An element placed after this one goes above `top`, not between it and its members.
   */
  readonly top?: string;
}

/** Keys the arranged stack must stay strictly between: a container's key and the key above its subtree. */
export interface ArrangeBounds {
  readonly low?: string | undefined;
  readonly high?: string | undefined;
}

/** The stack after a move, as ids bottom to top. */
function moved(stack: readonly StackEntry[], selected: ReadonlySet<string>, mode: ArrangeMode): string[] {
  const ids = stack.map((entry) => entry.id);
  const picked = ids.filter((id) => selected.has(id));
  const rest = ids.filter((id) => !selected.has(id));
  if (mode === "front") return [...rest, ...picked];
  if (mode === "back") return [...picked, ...rest];
  const next = [...ids];
  if (mode === "forward") {
    // Top down, so a selected element never jumps over another selected one that has not moved yet.
    for (let index = next.length - 2; index >= 0; index -= 1) {
      const id = next[index]!;
      if (!selected.has(id) || selected.has(next[index + 1]!)) continue;
      next[index] = next[index + 1]!;
      next[index + 1] = id;
    }
    return next;
  }
  for (let index = 1; index < next.length; index += 1) {
    const id = next[index]!;
    if (!selected.has(id) || selected.has(next[index - 1]!)) continue;
    next[index] = next[index - 1]!;
    next[index - 1] = id;
  }
  return next;
}

/**
 * The new keys an arrange writes, by id. Elements whose place did not change are not in the map.
 *
 * `stack` must be sorted ascending by `order`. Each run of moved elements between two unmoved
 * neighbours gets keys between those neighbours' keys, in stack order.
 */
export function arrangeOrders(
  stack: readonly StackEntry[],
  selected: ReadonlySet<string>,
  mode: ArrangeMode,
  bounds: ArrangeBounds = {},
): Map<string, string> {
  const before = stack.map((entry) => entry.id);
  const after = moved(stack, selected, mode);
  // First try: a selected element that kept its place keeps its key. If that leaves the final stack
  // out of order, every selected element in a changed stretch is re-keyed instead.
  try {
    const tight = keysFor(stack, after, (id, index) => !selected.has(id) || before[index] === id, bounds);
    if (ascending(after, stack, tight)) return tight;
  } catch {
    // A kept key that is out of place leaves a gap with its bounds reversed; re-key instead.
  }
  return keysFor(stack, after, (id) => !selected.has(id), bounds);
}

function ascending(after: readonly string[], stack: readonly StackEntry[], writes: ReadonlyMap<string, string>): boolean {
  const keyOf = new Map(stack.map((entry) => [entry.id, entry.order]));
  const topOf = new Map(stack.map((entry) => [entry.id, entry.top ?? entry.order]));
  for (const [id, key] of writes) {
    keyOf.set(id, key);
    topOf.set(id, key);
  }
  for (let index = 1; index < after.length; index += 1) {
    if (!(topOf.get(after[index - 1]!)! < keyOf.get(after[index]!)!)) return false;
  }
  return true;
}

function keysFor(
  stack: readonly StackEntry[],
  after: readonly string[],
  keeps: (id: string, index: number) => boolean,
  bounds: ArrangeBounds,
): Map<string, string> {
  const keyOf = new Map(stack.map((entry) => [entry.id, entry.order]));
  // A re-keyed element's members follow it and are re-keyed by the caller, so its top is its new key.
  const topOf = new Map(stack.map((entry) => [entry.id, entry.top ?? entry.order]));
  const writes = new Map<string, string>();
  const fixed = after.map((id, index) => keeps(id, index));
  let index = 0;
  while (index < after.length) {
    if (fixed[index]) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < after.length && !fixed[end]) end += 1;
    // Widen past fixed neighbors whose keys equal or invert the stretch bounds (equal keys from concurrent appends).
    while (true) {
      const lowKey = index > 0 ? topOf.get(after[index - 1]!) : bounds.low;
      const highKey = end < after.length ? keyOf.get(after[end]!) : bounds.high;
      if (lowKey !== undefined && highKey !== undefined && !(lowKey < highKey)) {
        if (end < after.length && keyOf.get(after[end]!) === lowKey) {
          end += 1;
          continue;
        }
        if (index > 0 && topOf.get(after[index - 1]!) === highKey) {
          index -= 1;
          continue;
        }
      }
      break;
    }
    let low = index > 0 ? topOf.get(after[index - 1]!) : bounds.low;
    const high = end < after.length ? keyOf.get(after[end]!) : bounds.high;
    for (let cursor = index; cursor < end; cursor += 1) {
      const id = after[cursor]!;
      const key = orderBetween(low, high);
      writes.set(id, key);
      keyOf.set(id, key);
      topOf.set(id, key);
      low = key;
    }
    index = end;
  }
  return writes;
}
