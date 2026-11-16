// The plan: one spatial answer for a whole list, board or carousel.
//
// A plan is data — id to offset — which is why the same model serves the sortable list,
// the board, the overlay and (later) the virtual window. The engine applies a plan
// through tracks, so a plan is animated by the same settle as everything else.
//
// Every function here is pure: no DOM, no clock, and no mutation of the items it is
// given. That is what lets the same input be evaluated twice in a test and compared.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Rect } from "../geometry";
import { applySort } from "../sortable";
import type { DragItem } from "../sortable";
import type { Plan, PlanEntry, SortableOrientation } from "./types";

/**
 * An item the plan can move: the identity the list knows it by, and where it was
 * measured.
 *
 * `rect` is deliberately allowed to be absent. The controller builds this list from
 * measurements, and a node unmounted mid-drag, or one the host could not lay out, has
 * none — passing it as "no slot" is what lets the plan leave that item out instead of
 * inventing an offset for it. A disabled item is left out of the permutation as well: a
 * move that counted it as an ordinary row would slide other rows onto a slot it never
 * vacates, stacking them on top of it. The cost is that its space is not reserved; the
 * caller keeps disabled rows out of a sortable drag, and a later scene pass is where
 * reserved slots belong.
 */
export interface SortablePlanItem {
  readonly id: string;
  readonly rect: Rect | undefined;
  readonly disabled?: boolean;
}

/** What a sortable plan needs: the items as they are now, and which one moved where. */
export interface SortablePlanInput {
  /** The items in document order, with their measured rects. */
  readonly items: readonly SortablePlanItem[];
  readonly activeId: string;
  readonly overId: string | undefined;
  readonly orientation?: SortableOrientation;
  /**
   * The active item's own offset. Not read by this function: the permutation already says
   * which way every slot moves, and the active item is absent from the plan because the
   * controller applies this delta as the dragged transform. Kept on the input because the
   * caller measures items and delta in one pass, and a second input shape for the same
   * facts is the duplication this layer exists to delete.
   */
  readonly activeDelta?: { readonly x: number; readonly y: number };
}

/**
 * The offset every item should take while a drag is in flight.
 *
 * The active item is absent from the plan: it follows the pointer, not a slot, and a
 * plan entry for it would fight the drag transform. Rejected alternative: include it
 * with its own delta, which makes two subsystems write one element's transform.
 *
 * The slots are the items' rects in document order — the list has not reordered yet, the
 * transforms are what will make it look reordered — so an item's target is the rect at
 * its new index in the permutation `applySort` returns. A vertical or horizontal list
 * takes only its own axis from that rect, because the movement a user sees is "one row
 * up", not "onto that exact point"; a grid takes the whole top-left difference, because
 * a grid item wrapping to another row moves on both axes. Both forms read the measured
 * rects, which is how a CSS gap is honoured: the step is the slot pitch (row girth plus
 * gap), never the item's own size.
 */
export function sortablePlan(input: SortablePlanInput): Plan {
  const plan = new Map<string, PlanEntry>();
  const { activeId, overId } = input;
  // No target, or a target that is the active item itself, is not a move. The early
  // return states that as a contract rather than leaving it to applySort's unchanged
  // order, which would still produce an empty plan but for an incidental reason.
  if (overId === undefined || overId === activeId) return plan;

  const items = measurable(input.items);
  const from = indexOf(items, activeId);
  const to = indexOf(items, overId);
  // The active item was not measured, or the over item is not part of the move: no slot
  // can be named, and a plan built from half a layout would move rows onto each other.
  if (from < 0 || to < 0) return plan;

  const orientation = input.orientation ?? "vertical";
  const order = applySort(items, activeId, overId);
  for (let next = 0; next < order.length; next += 1) {
    const id = order[next];
    // The active item is the pointer's to move; it is never a plan entry. An id that was
    // filtered out between applySort and here cannot happen (the permutation is over the
    // filtered list), but the array stays total without a non-null assertion.
    if (id === undefined || id === activeId) continue;
    const previous = indexOf(items, id);
    // A displaced item changes index by definition; anything else keeps its slot and
    // stays out of the plan, so the plan lists movements rather than every measured item.
    if (previous < 0 || previous === next) continue;
    const slot = items[next];
    const current = items[previous];
    if (slot === undefined || current === undefined) continue;
    plan.set(id, offsetFor(orientation, current.rect, slot.rect));
  }
  return plan;
}

/** A one-entry plan: what the drag overlay or a single moving element needs. */
export function singlePlan(id: string, entry: PlanEntry): Plan {
  // Its own map, so the overlay's plan cannot be mutated through another holder of the
  // same object. A one-entry map is small enough that sharing it would save nothing.
  return new Map([[id, entry]]);
}

/**
 * The items a plan may move: measured, and not disabled.
 *
 * Only the origin is checked for finiteness, because the origin is the only part of a
 * rect the plan reads. A zero-sized box is still a slot — an item collapsing to nothing
 * on its way out keeps its place until it leaves — while a NaN origin is a measurement
 * that failed, and including it would turn the offsets that read its slot into NaN.
 */
function measurable(items: readonly SortablePlanItem[]): readonly DragItem[] {
  const live: DragItem[] = [];
  for (const item of items) {
    if (item.disabled === true) continue;
    const rect = item.rect;
    if (rect === undefined) continue;
    if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)) continue;
    live.push({ id: item.id, rect });
  }
  return live;
}

/** The index of an id, or -1. Linear because a sortable list is tens of items, not thousands. */
function indexOf(items: readonly DragItem[], id: string): number {
  for (let index = 0; index < items.length; index += 1) {
    if (items[index]?.id === id) return index;
  }
  return -1;
}

/**
 * One item's offset for a slot change, along the axes the orientation runs on.
 *
 * A list keeps the perpendicular axis at zero even when the slot's rect sits a pixel
 * off it, because the movement the user perceives is along the list; a grid takes both,
 * because wrapping to another row is a move on both axes. The offsets can be zero in a
 * degenerate layout (two slots measured at the same point); the entry is still emitted,
 * because "this item changed slot" is the fact the caller asked for.
 */
function offsetFor(
  orientation: SortableOrientation,
  current: Rect,
  slot: Rect,
): PlanEntry {
  const x = slot.x - current.x;
  const y = slot.y - current.y;
  if (orientation === "grid") return { x, y };
  if (orientation === "horizontal") return { x, y: 0 };
  return { x: 0, y };
}

export type { Plan, PlanEntry, SortableOrientation };
