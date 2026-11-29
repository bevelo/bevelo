// React glue for roving focus: the registry lives in core; React reports each
// commit from a layout effect, after refs are attached, so focus follows state.
//
// @experimental — the shape may change in any minor release.

import { useRef } from "react";
import { createRovingFocusRegistry } from "@ui-kit/core/bindings/roving-focus";
import type { RovingFocusRegistry } from "@ui-kit/core/bindings/roving-focus";
import { useIsomorphicLayoutEffect } from "./primitive";

/** Focuses the item the primitive's tab stop names, after a `focusRequest` bump. */
export function useRovingFocus(
  focusRequest: number,
  activeValue: string,
): { readonly refFor: (value: string) => (node: HTMLElement | null) => void } {
  const roving = useRef<RovingFocusRegistry | null>(null);
  roving.current ??= createRovingFocusRegistry(focusRequest);
  const registry = roving.current;
  useIsomorphicLayoutEffect(() => {
    registry.sync(focusRequest, activeValue);
  }, [focusRequest, activeValue]);
  return { refFor: registry.refFor };
}
