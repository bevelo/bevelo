// Lifecycle as a projection of the drag state machine. The store remains the only
// owner of the drag; these events name what changed between two states so several
// consumers can observe a drag without callbacks in the coordinator options.
//
// @experimental — may change in any minor release.

import type { Dragging, Dropping, DragState, Operation } from "./state";

/** Which drag facts changed in one update. References are preserved by the reducer when unchanged. */
export interface DragUpdateChanges {
  readonly targetChanged: boolean;
  readonly operationChanged: boolean;
}

/** One lifecycle transition. `settled` carries the dropping state it resolves. */
export type DragLifecycleEvent<Op extends Operation = Operation> =
  | { readonly type: "start"; readonly state: Dragging<Op> }
  | { readonly type: "update"; readonly state: Dragging<Op>; readonly changes: DragUpdateChanges }
  | { readonly type: "end"; readonly state: Dropping<Op> }
  | { readonly type: "settled"; readonly state: Dropping<Op> };

/**
 * Projects one state transition to its lifecycle event, or null when nothing observable
 * happened. One input produces at most one event; a direct restart from dropping is a
 * start of the next drag, not a settle of the previous one.
 */
export function dragTransitionEvent<Op extends Operation>(
  before: DragState<Op>,
  after: DragState<Op>,
): DragLifecycleEvent<Op> | null {
  if (before === after) return null;
  if ((before.phase === "idle" || before.phase === "dropping") && after.phase === "dragging") return { type: "start", state: after };
  if (before.phase === "dragging" && after.phase === "dragging") {
    return {
      type: "update",
      state: after,
      changes: {
        targetChanged: before.target !== after.target,
        operationChanged: before.operation !== after.operation,
      },
    };
  }
  if (before.phase === "dragging" && after.phase === "dropping") return { type: "end", state: after };
  if (before.phase === "dropping" && after.phase === "idle") return { type: "settled", state: before };
  return null;
}
