// <ui-slider> — strict custom element: track with fill, thumb and hidden input;
// the pointer geometry is the root slot's own binding, wired by the kernel.
//
// @experimental — the distribution's shape may change in any minor release.

import { sliderPrimitive } from "@bevelo/core/primitives/slider";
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
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-slider": InstanceType<typeof UiSliderElement>;
  }
}
