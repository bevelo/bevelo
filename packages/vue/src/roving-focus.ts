// Vue glue for roving focus: the registry lives in core; Vue reports each
// commit from a post-render watcher, after refs are attached, so focus follows
// state. Same contract the React adapter implements.
//
// @experimental — the headless Vue path is new; the shape may change in any
// minor release.

import { watchPostEffect } from "vue";
import { createRovingFocusRegistry } from "@ui-kit/core/bindings/roving-focus";

/** Focuses the item the primitive's tab stop names, after a `focusRequest` bump. */
export function useRovingFocus(
  focusRequest: () => number,
  activeValue: () => string,
): { readonly refFor: (value: string) => (node: unknown) => void } {
  const registry = createRovingFocusRegistry(focusRequest());
  watchPostEffect(() => {
    registry.sync(focusRequest(), activeValue());
  });
  return {
    refFor: (value: string) => (node: unknown) => {
      registry.refFor(value)(node as HTMLElement | null);
    },
  };
}
