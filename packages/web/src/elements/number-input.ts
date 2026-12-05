// <bevelo-number-input> — strict custom element: a group holding the decrement
// button, a plain text field and the increment button. Typing settles when
// focus leaves or on Enter, clamped to min/max, snapped to the step and
// written in the locale. Form-associated: the number is submitted as is.
//
// Children with `slot="scrub-area"` are scrub areas: a press and drag on one
// steps the value, with the pointer locked where the browser allows it.
//
// @stable — follows semver.

import { bindNumberInputScrubArea, focusNumberInput, startNumberInputScrub } from "@bevelo/core";
import { numberInputPrimitive } from "@bevelo/core/primitives/number-input";
import type { NumberInputSetOptions, PrimitiveNumberInputApi } from "@bevelo/core/primitives/number-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

type StepOptions = number | (NumberInputSetOptions & { readonly large?: boolean });

export const UiNumberInputElement = defineStrictElement(numberInputPrimitive, {
  tag: "bevelo-number-input",
  form: formField("value", "value", (raw) => (raw === null ? "" : raw)),
  bindings: {
    value: "number",
    defaultValue: "number",
    min: "number",
    max: "number",
    step: "number",
    largeStep: "number",
    smallStep: "number",
    precision: "number",
    wheel: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    label: "text",
    name: "text",
    locale: "text",
  },
  events: {
    onChange: "bevelo-change",
    onCommit: "bevelo-commit",
  },
  extendApi: (api: PrimitiveNumberInputApi) => {
    const stepCall = (direction: 1 | -1, by: StepOptions | undefined): boolean =>
      typeof by === "number" ? api.step(direction * by) : direction > 0 ? api.increment(by) : api.decrement(by);
    return {
      getValue: () => api.getValue(),
      setValue: (next: number | null, options?: NumberInputSetOptions) => api.setValue(next, options),
      increment: (by?: StepOptions) => stepCall(1, by),
      decrement: (by?: StepOptions) => stepCall(-1, by),
      focus: () => focusNumberInput(api),
      scrub: (event: PointerEvent, area: HTMLElement) => startNumberInputScrub(api, event, area),
    };
  },
  bind: (host, instance) => {
    const api = instance.api as PrimitiveNumberInputApi;
    const areas = [...host.querySelectorAll<HTMLElement>("[slot='scrub-area']")];
    const detach = areas.map((area) => {
      area.setAttribute("data-slot", "number-input-scrub-area");
      return bindNumberInputScrubArea(area, api);
    });
    return () => {
      for (const off of detach) off();
    };
  },
  compose: ({ part, slotted }) => [
    part("root", [...slotted("scrub-area"), part("group", [part("decrement"), part("control"), part("increment")])]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-number-input": InstanceType<typeof UiNumberInputElement>;
  }
}
