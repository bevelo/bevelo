// <bevelo-number-input> — strict custom element: a spinbutton with decrement and
// increment buttons, clamped to min/max and rounded to the step and precision.
// Form-associated: the number is submitted in its decimal form.
//
// @experimental — the distribution's shape may change in any minor release.

import { numberInputPrimitive } from "@bevelo/core/primitives/number-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiNumberInputElement = defineStrictElement(numberInputPrimitive, {
  tag: "bevelo-number-input",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part }) => [
    part("root", [part("group", [part("control"), part("decrement"), part("increment")])]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-number-input": InstanceType<typeof UiNumberInputElement>;
  }
}
