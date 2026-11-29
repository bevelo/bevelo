// <ui-slider> — strict custom element: track with fill, thumb and hidden input;
// the pointer geometry is the shared `bindSlider` binding on the root.
//
// @experimental — the distribution's shape may change in any minor release.

import { sliderPrimitive } from "@ui-kit/core/primitives/slider";
import { bindSlider } from "@ui-kit/core";
import type { PrimitiveSliderApi } from "@ui-kit/core/primitives/slider";
import { defineStrictElement } from "../strict/element";

export const UiSliderElement = defineStrictElement(sliderPrimitive, {
  tag: "ui-slider",
  bindings: {
    min: "number",
    max: "number",
    step: "number",
    value: "number",
    defaultValue: "number",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    orientation: "text",
    label: "text",
    labelledBy: "text",
    name: "text",
  },
  events: {
    onChange: "ui-change",
  },
  compose: ({ part }) => [
    part("root", [
      part("track", [part("fill")]),
      part("thumb"),
      part("input"),
    ]),
  ],
  bind: (host, instance) => {
    const root = host.querySelector('[role="slider"]');
    if (!(root instanceof HTMLElement)) return undefined;
    return bindSlider(root, instance.api as unknown as PrimitiveSliderApi);
  },
});
