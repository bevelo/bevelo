// Solid glue for roving focus: the registry lives in core; Solid reports each
// change from an effect, after the refs of the rendered items are attached.
//
// @experimental — the shape may change in any minor release.

import { createEffect } from "solid-js";
import type { Accessor } from "solid-js";
import { createRovingFocusRegistry } from "@ui-kit/core/bindings/roving-focus";

/** Focuses the item the primitive's tab stop names, after a `focusRequest` bump. */
export function useRovingFocus(
  focusRequest: Accessor<number>,
  activeValue: Accessor<string>,
): { readonly refFor: (value: string) => (node: HTMLElement | null) => void } {
  // Read once at setup, outside any tracking scope: only a later bump focuses.
  const registry = createRovingFocusRegistry(focusRequest());
  createEffect(() => {
    registry.sync(focusRequest(), activeValue());
  });
  return { refFor: registry.refFor };
}
