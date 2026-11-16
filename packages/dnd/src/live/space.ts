// The registry: which elements exist, and what their rects are right now.
//
// A registry rather than an array the host rebuilds every render, because "this element
// is draggable" is a DOM fact that outlives any one render, while a rect is a
// measurement that expires on scroll. Splitting the two is what lets a drag re-measure
// fifty nodes without anything re-rendering.

import type { DragSpace, DragControllerOptions } from "./types";

/** Creates a registry over one document. */
export function createDragSpace(document?: Document): DragSpace {
  void document;
  throw new Error("createDragSpace is not implemented yet");
}

/** The space a controller created for itself, when the host passed none. */
export type { DragSpace };
