// Sorting is the pure half of a sortable list: a permutation of ids, and the
// displacement each row takes while a drag is in flight. Neither knows what a
// drag session is, so both can be checked with plain objects.
//
// The displacement half is a port of dnd-kit's sorting strategies
// (@dnd-kit/sortable verticalListSortingStrategy / horizontalListSortingStrategy
// / rectSortingStrategy), because that arithmetic is the part a hand-rolled
// "move each row to its prospective slot's rect" kept getting subtly wrong:
// the reference shifts every row strictly between the active index and the
// over index by one active-item pitch — measured gap included — which is the
// only answer that stays gap-consistent when the pointer sits between two
// rows. The grid form is the reference's rectSortingStrategy: each row moves
// to the rect it would occupy after arrayMove, scale included.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Rect } from "./geometry";

/** An item a session can drag: the identity it is known by and its measured rect. */
export interface DragItem {
  readonly id: string;
  readonly rect: Rect;
  /**
   * Whether the item can be a collision candidate — the droppable half of the
   * sortable row's dual registration. Absent means yes: every measured item
   * used to collide, and a caller that never heard of the flag keeps that.
   * The active item's own rect is offered as a candidate only when this is
   * true, which is what lets "still home" win the nearest-centre answer until
   * the drag enters a neighbour's territory (dnd-kit's self-droppable).
   */
  readonly droppable?: boolean;
  /**
   * The rect the translated active item is built from when it differs from
   * `rect` — the activation-pinned measurement, so a scroll moving the whole
   * list under a still pointer still reads as travel through the slots.
   * `rect` itself always stays the fresh slot: it is what the item collides
   * as a candidate (its home), and what every other item's displacement reads.
   * Absent for every item but the pinned active one.
   */
  readonly pinnedRect?: Rect;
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
 * The order after moving a selected block onto the active item's target.
 *
 * The active item is the only collision participant; the rest of `ids` is cargo
 * travelling with it. The block keeps the order it already had in the list,
 * because a selection is a set and a reorder is a sequence. Direction is the
 * same rule applySort uses for one item: moving down inserts after the target,
 * moving up inserts before it. A target inside the cargo is not a target at
 * all, because the row the group is carrying cannot also be the gap it enters.
 */
export function applyMultiSort(
  order: readonly string[],
  activeId: string,
  overId: string,
  ids: readonly string[],
): string[] {
  const activeIndex = order.indexOf(activeId);
  const overIndex = order.indexOf(overId);
  if (activeIndex < 0 || overIndex < 0 || activeIndex === overIndex) return [...order];

  const known = new Set(order);
  const cargo = new Set(ids.filter((id) => known.has(id)));
  cargo.add(activeId);
  if (cargo.has(overId)) return [...order];
  const travelling = order.filter((id) => cargo.has(id));
  const remaining = order.filter((id) => !cargo.has(id));
  const target = remaining.indexOf(overId);
  if (target < 0) return [...order];
  const insertion = activeIndex < overIndex ? target + 1 : target;
  return [
    ...remaining.slice(0, insertion),
    ...travelling,
    ...remaining.slice(insertion),
  ];
}

/** What a sorting strategy is asked: indices into the measured list, and the rects. */
export interface SortingInput {
  /** The measured rects in item (document) order. */
  readonly rects: readonly Rect[];
  /** The dragged item's index in that order. */
  readonly activeIndex: number;
  /** The index of the item the drag is over; -1 when it is over nothing. */
  readonly overIndex: number;
  /** The index of the item this answer is for. */
  readonly index: number;
  /** The active item's own measured rect, when rects[activeIndex] is absent. */
  readonly activeRect?: Rect;
}

/** A row's drawn offset from its layout slot, plus the scale a grid move implies. */
export interface SortingTransform {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/** Picks one row's displacement; null means "no transform", the row stays put. */
export type SortingStrategy = (input: SortingInput) => SortingTransform | null;

const UNIT_SCALE = { scaleX: 1, scaleY: 1 } as const;

/**
 * dnd-kit's getItemGap, on our Rect: the space between the row at `index` and
 * its neighbour toward the active item, along `axis`. "x" reads left edges,
 * "y" reads top edges — the strategy picks the axis, this helper picks none.
 */
function gapOnAxis(
  rects: readonly Rect[],
  index: number,
  activeIndex: number,
  axis: "x" | "y",
): number {
  const current = rects[index];
  const previous = rects[index - 1];
  const next = rects[index + 1];
  if (current === undefined) return 0;
  const near = axis === "y" ? current.y : current.x;
  const far = axis === "y" ? current.y + current.height : current.x + current.width;
  const previousFar =
    previous === undefined ? undefined : axis === "y" ? previous.y + previous.height : previous.x + previous.width;
  const previousNear = previous === undefined ? undefined : axis === "y" ? previous.y : previous.x;
  const nextNear = next === undefined ? undefined : axis === "y" ? next.y : next.x;
  const nextFar = next === undefined ? undefined : axis === "y" ? next.y + next.height : next.x + next.width;

  if (activeIndex < index) {
    // The displaced row sits below/right of the drag: measure back toward it.
    if (previousNear !== undefined && previousFar !== undefined) return near - previousFar;
    if (nextNear !== undefined) return nextNear - far;
    return 0;
  }
  // The displaced row sits above/left of the drag: measure forward toward it.
  if (nextNear !== undefined && nextFar !== undefined) return nextNear - far;
  if (previousFar !== undefined && previousNear !== undefined) return near - previousFar;
  return 0;
}

/**
 * dnd-kit's verticalListSortingStrategy, verbatim modulo Rect field names.
 *
 * Rows strictly between the active index and the over index shift up by one
 * active-item pitch plus the measured gap; the active row itself answers its
 * landing offset against the over slot (the drag-overlay/placeholder case —
 * a pointer drag never reads this branch because the pointer owns the row).
 */
export const verticalSortingStrategy: SortingStrategy = (input) => {
  const activeRect = input.rects[input.activeIndex] ?? input.activeRect;
  if (activeRect === undefined) return null;

  if (input.index === input.activeIndex) {
    const overRect = input.rects[input.overIndex];
    if (overRect === undefined) return null;
    return {
      x: 0,
      y:
        input.activeIndex < input.overIndex
          ? overRect.y + overRect.height - (activeRect.y + activeRect.height)
          : overRect.y - activeRect.y,
      ...UNIT_SCALE,
    };
  }

  const gap = gapOnAxis(input.rects, input.index, input.activeIndex, "y");
  if (input.index > input.activeIndex && input.index <= input.overIndex) {
    return { x: 0, y: -activeRect.height - gap, ...UNIT_SCALE };
  }
  if (input.index < input.activeIndex && input.index >= input.overIndex) {
    return { x: 0, y: activeRect.height + gap, ...UNIT_SCALE };
  }
  return { x: 0, y: 0, ...UNIT_SCALE };
};

/** dnd-kit's horizontalListSortingStrategy — the same arithmetic on x. */
export const horizontalSortingStrategy: SortingStrategy = (input) => {
  const activeRect = input.rects[input.activeIndex] ?? input.activeRect;
  if (activeRect === undefined) return null;

  if (input.index === input.activeIndex) {
    const overRect = input.rects[input.overIndex];
    if (overRect === undefined) return null;
    return {
      x:
        input.activeIndex < input.overIndex
          ? overRect.x + overRect.width - (activeRect.x + activeRect.width)
          : overRect.x - activeRect.x,
      y: 0,
      ...UNIT_SCALE,
    };
  }

  const gap = gapOnAxis(input.rects, input.index, input.activeIndex, "x");
  if (input.index > input.activeIndex && input.index <= input.overIndex) {
    return { x: -activeRect.width - gap, y: 0, ...UNIT_SCALE };
  }
  if (input.index < input.activeIndex && input.index >= input.overIndex) {
    return { x: activeRect.width + gap, y: 0, ...UNIT_SCALE };
  }
  return { x: 0, y: 0, ...UNIT_SCALE };
};

/**
 * dnd-kit's rectSortingStrategy, the grid form: arrayMove the measured rects
 * and answer each row's offset to the rect it would occupy — position and
 * scale both, because a grid cell can change size between slots.
 */
export const rectSortingStrategy: SortingStrategy = (input) => {
  const newRects = arrayMoveRects(input.rects, input.overIndex, input.activeIndex);
  const oldRect = input.rects[input.index];
  const newRect = newRects[input.index];
  if (oldRect === undefined || newRect === undefined) return null;
  return {
    x: newRect.x - oldRect.x,
    y: newRect.y - oldRect.y,
    scaleX: oldRect.width > 0 ? newRect.width / oldRect.width : 1,
    scaleY: oldRect.height > 0 ? newRect.height / oldRect.height : 1,
  };
};

/** The strategy an orientation runs: the reference's three, picked once. */
export function sortingStrategy(orientation: Orientation): SortingStrategy {
  if (orientation === "horizontal") return horizontalSortingStrategy;
  if (orientation === "grid") return rectSortingStrategy;
  return verticalSortingStrategy;
}

/** dnd-kit's arrayMove over rects: from `from` to `to`, everything else shifts. */
function arrayMoveRects(rects: readonly Rect[], from: number, to: number): Rect[] {
  const next = [...rects];
  const clamped = to < 0 ? next.length + to : to;
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return next;
  next.splice(clamped, 0, moved);
  return next;
}
