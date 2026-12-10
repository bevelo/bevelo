// <bevelo-slider> — strict custom element: a group around the control, whose
// track holds the fill and one thumb per value. Each thumb holds the native
// range input that takes focus. A range is set through the `value` property
// as an array; the attribute takes one number. The form gets `"start/end"`
// for a range.
//
// @stable — follows semver.

import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type { PrimitiveSliderApi } from "@bevelo/core/primitives/slider";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";
import type { StrictTreeChild } from "../strict/element";

export const UiSliderElement = defineStrictElement(sliderPrimitive, {
  tag: "bevelo-slider",
  form: formField("value", "value", (raw) => (Array.isArray(raw) ? raw.join("/") : raw)),
  bindings: {
    min: "number",
    max: "number",
    step: "number",
    largeStep: "number",
    minStepsBetweenThumbs: "number",
    value: "number",
    defaultValue: "number",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    required: "boolean",
    orientation: "text",
    label: "text",
    labelledBy: "text",
    name: "text",
    locale: "text",
  },
  events: {
    onChange: "bevelo-change",
    onCommit: "bevelo-commit",
  },
  extendApi: (api: PrimitiveSliderApi, host) =>
    Object.assign(Object.create(api) as object, {
      focus: (thumb = 0) =>
        host.querySelector<HTMLElement>(`input[data-slot="slider-thumb-input"][data-index="${String(thumb)}"]`)?.focus(),
    }) as PrimitiveSliderApi & { focus(thumb?: number): void },
  compose: ({ part, instance, slotted }) => {
    const value = (instance.api as PrimitiveSliderApi).value;
    const count = Array.isArray(value) ? Math.max(1, value.length) : 1;
    const content = slotted("thumb");
    const thumbs: StrictTreeChild[] = [];
    for (let index = 0; index < count; index += 1) {
      thumbs.push(part("thumb", [...(index === 0 ? content : []), part("thumb-input", [], {}, { index })], {}, { index }));
    }
    return [part("root", [part("control", [part("track", [part("fill"), ...thumbs])])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-slider": InstanceType<typeof UiSliderElement>;
  }
}
