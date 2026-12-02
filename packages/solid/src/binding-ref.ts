// The one piece of glue every DOM binding needs on Solid: a ref that binds the
// element it receives, and unbinds when the element changes or the owner is
// disposed. The binding itself lives in `@bevelo/core/bindings`.
//
// @experimental — the shape may change in any minor release.

import { onCleanup } from "solid-js";

/** A ref that runs `bind` on each element it is attached to. */
export function createBindingRef(bind: (element: HTMLElement) => () => void): (node: unknown) => void {
  let cleanup: (() => void) | undefined;
  let bound: HTMLElement | undefined;
  onCleanup(() => {
    cleanup?.();
    cleanup = undefined;
    bound = undefined;
  });
  return (node: unknown) => {
    const element = node instanceof HTMLElement ? node : undefined;
    // Solid may re-apply a spreading ref with the same element when unrelated
    // attributes change. Rebinding then would reset gesture-channel state in the
    // middle of a drag, so the same node is idempotent rather than unbound first.
    if (element === bound) {
      return;
    }
    cleanup?.();
    bound = element;
    cleanup = element === undefined ? undefined : bind(element);
  };
}
