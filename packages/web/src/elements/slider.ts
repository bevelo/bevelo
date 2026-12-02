// <bevelo-slider> — strict custom element: track with fill, thumb and hidden input;
// the pointer geometry is the root slot's own binding, wired by the kernel.
//
// @stable — follows semver.

import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type { PrimitiveSliderApi } from "@bevelo/core/primitives/slider";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiSliderElement = defineStrictElement(sliderPrimitive, {
  tag: "bevelo-slider",
  form: formField("value"),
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
    onChange: "bevelo-change",
  },
  extendApi: (api: PrimitiveSliderApi, host) => ({
    ...api,
    get value() {
      return api.value;
    },
    get dragging() {
      return api.dragging;
    },
    getValue: () => api.value,
    focus: () => host.querySelector<HTMLElement>("[role='slider']")?.focus(),
  }),
  compose: ({ part, slotted }) => [
    part("root", [
      part("track", [part("fill")]),
      part("thumb", [...slotted("thumb")]),
      part("input"),
    ]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-slider": InstanceType<typeof UiSliderElement>;
  }
}
