// One drag at a time.
//
// The controller is the object the old component code wrote by hand: it turns pointer
// signals into a session, applies the modifiers once, measures through one cache,
// resolves what the active node is over, and reports the order the list would take.
// Everything it decides is a pure function from the modules next door; what it owns is
// the lifecycle.

import type { DragController, DragControllerOptions, DragSpace } from "./types";

/**
 * Creates a controller. It owns nothing until `attach` is called for a node, so a
 * context can create one while no items exist yet.
 */
export function createDragController(options: DragControllerOptions): DragController {
  void options;
  throw new Error("createDragController is not implemented yet");
}

export type { DragController, DragControllerOptions, DragSpace };
