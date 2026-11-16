// Sorting is the pure half of a sortable list: a permutation of ids, and a
// collision strategy that respects the list's axis. Neither knows what a drag
// session is, so both can be checked with plain objects.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Collision, CollisionCandidate, Strategy } from "./collision";
import { closestCenter } from "./collision";
import type { Rect } from "./geometry";
import { center } from "./geometry";

/** An item a session can drag: the identity it is known by and its measured rect. */
export interface DragItem {
  readonly id: string;
  readonly rect: Rect;
}

/** The axis a sortable list runs along; grid means both axes matter equally. */
export type Orientation = "vertical" | "horizontal" | "grid";

/**
 * The order after moving the active item onto the over item's slot.
 *
 * Stable and pure: items that are not the active one keep their relative order,
 * and the input array is never touched. Index lookups are linear rather than a
 * Map because building a Map allocates one entry per item on every pointermove,
 * and a sortable list is tens of items, not thousands.
 *
 * An id that is not in the list, or an over id equal to the active id, returns
 * the order unchanged: it is the answer a caller can use without a branch.
 */
export function applySort(
  items: readonly DragItem[],
  activeId: string,
  overId: string,
): string[] {
  const order = items.map((item) => item.id);
  const from = order.indexOf(activeId);
  const to = order.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return order;
  const [moved] = order.splice(from, 1);
  if (moved === undefined) return items.map((item) => item.id); // unreachable: from was found
  order.splice(to, 0, moved);
  return order;
}

/**
 * A collision strategy that prefers candidates sharing the list's perpendicular
 * axis, and falls back to the axis distance alone when none does.
 *
 * The filter is a preference, not a gate. Rejected alternative: rejecting every
 * candidate off the axis, which loses the target as soon as a row is dragged
 * half outside its column and leaves the session with no over id mid-gesture.
 * Grid defers to closestCenter, where both axes participate equally.
 */
export function sortableStrategy(orientation: Orientation): Strategy {
  if (orientation === "grid") return closestCenter;

  const vertical = orientation === "vertical";
  return (input) => {
    const active = center(input.active.rect);
    const preferred: CollisionCandidate[] = [];
    for (const candidate of input.candidates) {
      if (overlapsAcross(input.active.rect, candidate.rect, vertical)) preferred.push(candidate);
    }
    const pool = preferred.length > 0 ? preferred : input.candidates;
    let best: Collision | undefined;
    for (const candidate of pool) {
      const other = center(candidate.rect);
      // Ranking by the axis coordinate only: the item travels along one axis, so
      // the perpendicular offset is noise, not a reason to prefer a neighbour.
      const distance = vertical ? Math.abs(other.y - active.y) : Math.abs(other.x - active.x);
      if (best === undefined || distance < best.score) {
        best = { id: candidate.id, score: distance };
      }
    }
    return best;
  };
}

/**
 * Whether the two rects share space across the list's axis. A one-pixel sliver
 * counts: the row a drag is over may be only partly visible.
 */
function overlapsAcross(active: Rect, candidate: Rect, vertical: boolean): boolean {
  const start = vertical ? active.x : active.y;
  const end = start + (vertical ? active.width : active.height);
  const otherStart = vertical ? candidate.x : candidate.y;
  const otherEnd = otherStart + (vertical ? candidate.width : candidate.height);
  return Math.min(end, otherEnd) - Math.max(start, otherStart) > 0;
}
