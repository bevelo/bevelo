// The plan: one spatial answer for a whole list, board or carousel.
//
// A plan is data — id to offset — which is why the same model serves the sortable list,
// the board, the overlay and (later) the virtual window. The engine applies a plan
// through tracks, so a plan is animated by the same settle as everything else.
//
// The sortable answer is dnd-kit's sorting strategy, not a slot diff: rows strictly
// between the active index and the over index shift by one active-item pitch (measured
// gap included), and the grid form moves every row to the rect arrayMove would give it.
// See sortable.ts for the port and the reasoning; this file only maps ids to indices.
//
// Every function here is pure: no DOM, no clock, and no mutation of the items it is
// given. That is what lets the same input be evaluated twice in a test and compared.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Rect } from "../geometry";
import { sortingStrategy } from "../sortable";
import type { DragItem } from "../sortable";
import type { Plan, PlanEntry, SortableOrientation } from "./types";

/**
 * An item the plan can move: the identity the list knows it by, and where it was
 * measured.
 *
 * `rect` is deliberately allowed to be absent. The controller builds this list from
 * measurements, and a node unmounted mid-drag, or one the host could not lay out, has
 * none — passing it as "no slot" is what lets the plan leave that item out instead of
 * inventing an offset for it. A disabled item stays in: it still occupies a slot and
 * still makes room, which is what dnd-kit's strategy does with it.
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
}

/**
 * The offset every item should take while a drag is in flight.
 *
 * The active item is absent from the plan: it follows the pointer, not a slot, and a
 * plan entry for it would fight the drag transform. Rejected alternative: include it
 * with its own delta, which makes two subsystems write one element's transform.
 *
 * Indices are computed on the measurable list — the same filtered list the offsets
 * are written against — so a row that could not be measured cannot shift the answer
 * for the rows around it.
 */
export function sortablePlan(input: SortablePlanInput): Plan {
  const plan = new Map<string, PlanEntry>();
  const { activeId, overId } = input;
  // No target, or a target that is the active item itself (the self-droppable's
  // "still home" answer), is not a move.
  if (overId === undefined || overId === activeId) return plan;

  const items = measurable(input.items);
  const activeIndex = indexOf(items, activeId);
  const overIndex = indexOf(items, overId);
  // The active item was not measured, or the over item is not part of the move: no
  // slot can be named, and a plan built from half a layout would move rows onto
  // each other.
  if (activeIndex < 0 || overIndex < 0) return plan;

  const rects = items.map((item) => item.rect);
  const activeRect = items[activeIndex]?.rect;
  const strategy = sortingStrategy(input.orientation ?? "vertical");
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item === undefined || item.id === activeId) continue;
    const transform = strategy({
      rects,
      activeIndex,
      overIndex,
      index,
      ...(activeRect === undefined ? {} : { activeRect }),
    });
    if (transform === null) continue;
    // A row the strategy leaves alone answers the unit transform; emitting it
    // would put every measured row in the plan and make "moved" meaningless.
    if (
      transform.x === 0 &&
      transform.y === 0 &&
      transform.scaleX === 1 &&
      transform.scaleY === 1
    ) {
      continue;
    }
    plan.set(item.id, {
      x: transform.x,
      y: transform.y,
      ...(transform.scaleX === transform.scaleY
        ? transform.scaleX === 1
          ? {}
          : { scale: transform.scaleX }
        : { scaleX: transform.scaleX, scaleY: transform.scaleY }),
    });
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
 * The items a plan may move: measured, disabled or not.
 *
 * Only the origin is checked for finiteness, because the origin is the only part of a
 * rect the plan reads. A zero-sized box is still a slot — an item collapsing to nothing
 * on its way out keeps its place until it leaves — while a NaN origin is a measurement
 * that failed, and including it would turn the offsets that read its slot into NaN.
 */
function measurable(items: readonly SortablePlanItem[]): readonly DragItem[] {
  const live: DragItem[] = [];
  for (const item of items) {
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

export type { Plan, PlanEntry, SortableOrientation };
