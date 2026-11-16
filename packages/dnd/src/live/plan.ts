// The plan: one spatial answer for a whole list, board or carousel.
//
// A plan is data — id to offset — which is why the same model serves the sortable list,
// the board, the overlay and (later) the virtual window. The engine applies a plan
// through tracks, so a plan is animated by the same settle as everything else.

import type { DragItem } from "../sortable";
import type { Plan, PlanEntry, SortableOrientation } from "./types";

/** What a sortable plan needs: the items as they are now, and which one moved where. */
export interface SortablePlanInput {
  /** The items in document order, with their measured rects. */
  readonly items: readonly DragItem[];
  readonly activeId: string;
  readonly overId: string | undefined;
  readonly orientation?: SortableOrientation;
  /** The active item's own offset, so its slot can be excluded from the plan. */
  readonly activeDelta?: { readonly x: number; readonly y: number };
}

/**
 * The offset every item should take while a drag is in flight.
 *
 * The active item is absent from the plan: it follows the pointer, not a slot, and a
 * plan entry for it would fight the drag transform. Rejected alternative: include it
 * with its own delta, which makes two subsystems write one element's transform.
 */
export function sortablePlan(input: SortablePlanInput): Plan {
  void input;
  throw new Error("sortablePlan is not implemented yet");
}

/** A one-entry plan: what the drag overlay or a single moving element needs. */
export function singlePlan(id: string, entry: PlanEntry): Plan {
  void id;
  void entry;
  throw new Error("singlePlan is not implemented yet");
}

export type { Plan, PlanEntry, SortableOrientation };
