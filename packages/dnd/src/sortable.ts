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
  /**
   * Where the item's layout slot is when `rect` is not it. A binding that pins
   * the active item's rect at activation — so a scroll cannot move the
   * collision target — carries the fresh slot measurement here, and a slot
   * strategy reads the direction of travel from `rect` minus this. Absent when
   * the two are the same rect, which is every item but the pinned active one.
   */
  readonly slotRect?: Rect;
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
 * Tuning for {@link sortableStrategy}. All fields optional; the defaults are
 * what a plain sortable list wants.
 */
export interface SortableStrategyOptions {
  /**
   * Dead band around a slot boundary, as a fraction of the active item's size
   * along the list's axis. Pointer samples jitter by a pixel or two and a pure
   * argmin flips the over id back and forth across the midpoint, so every
   * sample restarts the displaced rows' gap motion and the list visibly
   * oscillates. With a band, a challenger must beat the current target by this
   * much before the target changes; 0 restores the pure nearest-axis answer.
   */
  readonly hysteresis?: number;
}

/**
 * A collision strategy that answers "which slot is the dragged item in", not
 * "which candidate is nearest".
 *
 * The slot is the midpoint rule a reorderable list uses: the dragged item's
 * centre along the axis is compared against every other item's centre, and the
 * slot is the count of centres it has passed. That count is the insertion index
 * among the other items, so the over id is the item currently sitting in that
 * slot — `undefined` while the count is the item's own index, which is what
 * keeps a press that never reaches the next row's middle from reordering on
 * release. Nearest-centre cannot express that: the adjacent row is always the
 * nearest candidate, so it answered "over" from the first pixel of travel and a
 * drag upwards committed a move downwards.
 *
 * `active.index` is what makes the distinction possible; a caller that cannot
 * supply it gets {@link nearestOnAxis}, the previous nearest-candidate answer,
 * rather than a silent "never over". Grid defers to closestCenter, where both
 * axes participate equally.
 *
 * The slot answer is sticky inside `hysteresis`, keyed by active id so a new
 * drag starts clean: while the dragged centre sits within the band of the
 * middle that would flip the slot, the previous slot stands. The state lives in
 * the returned closure, so a host that builds the strategy once per list (the
 * sortable component does) gets the dead band for free; a strategy rebuilt per
 * sample would never remember it.
 */
export function sortableStrategy(
  orientation: Orientation,
  options: SortableStrategyOptions = {},
): Strategy {
  if (orientation === "grid") return closestCenter;

  const vertical = orientation === "vertical";
  const hysteresis = options.hysteresis ?? 0.25;
  const nearest = nearestOnAxis(vertical, hysteresis);
  let stick: { readonly activeId: string; readonly slot: number } | undefined;

  return (input) => {
    const index = input.active.index;
    if (index === undefined) return nearest(input);
    const candidates = input.candidates;
    if (candidates.length === 0) {
      stick = undefined;
      return undefined;
    }

    const middles = candidates.map((candidate) =>
      vertical ? center(candidate.rect).y : center(candidate.rect).x,
    );
    // Middles normally climb with list order; a rail running against the axis
    // (RTL horizontal) descends, and "passed" counts from the other side. The
    // slot algebra — count, then map to the displaced candidate — is the same.
    const head = middles[0];
    const tail = middles[middles.length - 1];
    const descending =
      middles.length > 1 && head !== undefined && tail !== undefined && tail < head;
    const activeCenter = center(input.active.rect);
    const coordinate = vertical ? activeCenter.y : activeCenter.x;
    const originCenter = center(input.active.originRect ?? input.active.rect);
    const home = vertical ? originCenter.y : originCenter.x;
    // Travel direction along the list's order, not the axis: in a descending
    // list forward travel shrinks the coordinate. A midpoint tie resolves
    // toward where the drag is going, so a keyboard step that lands exactly on
    // the next row's middle still moves one slot — and one coming back moves
    // one slot the other way.
    const along = descending ? home - coordinate : coordinate - home;
    const forward = along >= 0;
    const passed = (middle: number): boolean => {
      if (descending) return forward ? middle >= coordinate : middle > coordinate;
      return forward ? middle <= coordinate : middle < coordinate;
    };

    let slot = 0;
    for (const middle of middles) {
      if (passed(middle)) slot += 1;
    }

    if (
      stick !== undefined &&
      stick.activeId === input.active.id &&
      stick.slot !== slot &&
      Math.abs(slot - stick.slot) === 1
    ) {
      const boundary = middles[Math.min(slot, stick.slot)];
      const size = vertical ? input.active.rect.height : input.active.rect.width;
      const margin = hysteresis * (Number.isFinite(size) ? size : 0);
      if (boundary !== undefined && Math.abs(coordinate - boundary) < margin) {
        slot = stick.slot;
      }
    }
    stick = { activeId: input.active.id, slot };

    // The slot the item already occupies asks for no over id: answering with
    // the neighbour here is what made every drag start as a reorder.
    if (slot === index) return undefined;
    const overIndex = slot < index ? slot : slot - 1;
    const over = candidates[overIndex];
    if (over === undefined) return undefined;
    const middle = middles[overIndex];
    return {
      id: over.id,
      score: middle === undefined ? 0 : Math.abs(coordinate - middle),
    };
  };
}

/**
 * The nearest-candidate answer {@link sortableStrategy} gives a caller that
 * supplies no `active.index`: prefer candidates sharing the list's
 * perpendicular axis, rank the rest by axis distance, and keep the over id
 * sticky inside the hysteresis band. Retained for inputs that predate slot
 * indexing; every in-repo caller passes `index`.
 */
function nearestOnAxis(vertical: boolean, hysteresis: number): Strategy {
  let stick: { readonly activeId: string; readonly overId: string } | undefined;
  return (input) => {
    const active = center(input.active.rect);
    const activeSize = vertical ? input.active.rect.height : input.active.rect.width;
    const margin = hysteresis * (Number.isFinite(activeSize) ? activeSize : 0);
    const preferred: CollisionCandidate[] = [];
    for (const candidate of input.candidates) {
      if (overlapsAcross(input.active.rect, candidate.rect, vertical)) preferred.push(candidate);
    }
    const pool = preferred.length > 0 ? preferred : input.candidates;
    let best: Collision | undefined;
    let stickScore: number | undefined;
    for (const candidate of pool) {
      const other = center(candidate.rect);
      // Ranking by the axis coordinate only: the item travels along one axis, so
      // the perpendicular offset is noise, not a reason to prefer a neighbour.
      const distance = vertical ? Math.abs(other.y - active.y) : Math.abs(other.x - active.x);
      if (
        stick !== undefined &&
        stick.activeId === input.active.id &&
        candidate.id === stick.overId
      ) {
        stickScore = distance;
      }
      if (best === undefined || distance < best.score) {
        best = { id: candidate.id, score: distance };
      }
    }
    if (best === undefined) {
      stick = undefined;
      return undefined;
    }
    if (
      stick !== undefined &&
      stick.activeId === input.active.id &&
      stickScore !== undefined &&
      best.id !== stick.overId &&
      best.score >= stickScore - margin
    ) {
      return { id: stick.overId, score: stickScore };
    }
    stick = { activeId: input.active.id, overId: best.id };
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
