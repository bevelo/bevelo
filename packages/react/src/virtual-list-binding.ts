// React glue for the virtual list's DOM binding, which lives in core.
//
// @experimental: the shape may change in any minor release.

import { useEffect, useMemo } from "react";
import type { PrimitiveVirtualListApi, PrimitiveVirtualListOptions, VirtualListAlign } from "@ui-kit/core/primitives/virtual-list";
import { createVirtualListBinding } from "@ui-kit/core/bindings/virtual-list";
import { useIsomorphicLayoutEffect } from "./primitive";

export interface VirtualListBinding {
  readonly ref: (node: unknown) => void;
  readonly scrollToIndex: (index: number, align?: VirtualListAlign) => void;
}

/** Binds one host-owned scroller to the primitive, measuring after every commit. */
export function useVirtualListBinding(handle: {
  readonly api: PrimitiveVirtualListApi;
  readonly instance: { readonly options: () => PrimitiveVirtualListOptions };
}): VirtualListBinding {
  const binding = useMemo(
    () => createVirtualListBinding(handle.api, () => handle.instance.options()),
    [handle.api, handle.instance],
  );
  useEffect(() => () => binding.dispose(), [binding]);
  useIsomorphicLayoutEffect(() => {
    binding.measure();
  });
  return useMemo(() => ({ ref: binding.attach, scrollToIndex: binding.scrollToIndex }), [binding]);
}
