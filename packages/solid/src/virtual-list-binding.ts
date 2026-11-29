// Solid glue for the virtual list's DOM binding, which lives in core.
//
// @experimental: the shape may change in any minor release.

import { createEffect, onCleanup } from "solid-js";
import type { Accessor } from "solid-js";
import type { PrimitiveVirtualListApi, PrimitiveVirtualListOptions, VirtualListAlign } from "@ui-kit/core/primitives/virtual-list";
import { createVirtualListBinding as createCoreBinding } from "@ui-kit/core/bindings/virtual-list";

export interface VirtualListBinding {
  readonly ref: (node: unknown) => void;
  readonly scrollToIndex: (index: number, align?: VirtualListAlign) => void;
}

/** Binds one host-owned scroller to the primitive, measuring after state and prop commits. */
export function createVirtualListBinding(handle: {
  readonly api: PrimitiveVirtualListApi;
  readonly instance: { readonly options: () => PrimitiveVirtualListOptions };
  readonly revision: Accessor<number>;
}): VirtualListBinding {
  const binding = createCoreBinding(handle.api, () => handle.instance.options());
  onCleanup(binding.dispose);
  createEffect(() => {
    handle.revision();
    binding.measure();
  });
  return { ref: binding.attach, scrollToIndex: binding.scrollToIndex };
}
