// Store subscription helper for drag lifecycle events. It emits only transitions that
// happen after subscription; a consumer that attaches mid-drag reads the current state
// separately instead of receiving a fabricated start.
//
// @experimental — may change in any minor release.

import type { ReadableStore } from "@bevelo/runtime";
import { dragTransitionEvent } from "../pure/lifecycle";
import type { DragLifecycleEvent } from "../pure/lifecycle";
import type { DragState, Operation } from "../pure/state";

/** Subscribes to lifecycle transitions of one drag store. Returns the idempotent unsubscribe. */
export function monitorDrag<Op extends Operation>(
  store: ReadableStore<DragState<Op>>,
  listener: (event: DragLifecycleEvent<Op>) => void,
): () => void {
  let before = store.get();
  return store.subscribe(() => {
    const after = store.get();
    const event = dragTransitionEvent(before, after);
    before = after;
    if (event !== null) listener(event);
  });
}
