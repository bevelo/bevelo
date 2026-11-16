// The process frame: one lazy loop per module graph.
//
// Two modules used to carry their own copy of this (the stage and the scroll source), which
// is one requestAnimationFrame chain per module — and the failure mode is invisible until a
// page has three of them and the ordering guarantee (every read, then every compute, then
// every write) stops being one guarantee because there are three loops taking turns.
//
// Lazily, not at module scope: importing the engine on a server must not build a loop that
// nothing will ever run, and a module-level `createFrameLoop()` would also capture a
// document at import time. Rejected alternative: a plain module-level constant, which is
// what both copies did.
//
// A host that wants to own the frame passes `frame` explicitly (every engine API takes one),
// so this is only the default a component falls back to.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";

let loop: FrameLoop | null = null;

/** The loop a stage, a scroll source or a presence list uses when the host passes none. */
export function processFrameLoop(): FrameLoop {
  return loop ?? (loop = createFrameLoop());
}

/** Test seam: drops the default loop so a suite starts from a clean one. */
export function resetProcessFrameLoop(): void {
  loop?.dispose();
  loop = null;
}
