// React glue for the slider's DOM binding, which lives in core.
//
// @experimental: the shape may change in any minor release.

import type { PrimitiveSliderApi } from "@ui-kit/core/primitives/slider";
import { bindSlider } from "@ui-kit/core/bindings/slider";
import { useBindingRef } from "./binding-ref";

export interface SliderBinding {
  readonly ref: (node: unknown) => void;
}

/** Binds the host-owned slider root to the primitive through `bindSlider`. */
export function useSliderBinding(handle: { readonly api: PrimitiveSliderApi }): SliderBinding {
  return { ref: useBindingRef((element) => bindSlider(element, handle.api), [handle.api]) };
}
