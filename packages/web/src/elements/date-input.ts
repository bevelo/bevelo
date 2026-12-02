// <bevelo-date-input> — strict custom element: a typed date field that parses the
// locale's order, with an optional picker button (`pickable`) that reports
// `bevelo-open-picker`. Form-associated: the date is submitted as `YYYY-MM-DD`.
//
// @stable — follows semver.

import { dateInputPrimitive } from "@bevelo/core/primitives/date-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiDateInputElement = defineStrictElement(dateInputPrimitive, {
  tag: "bevelo-date-input",
  form: formField("value", "internal"),
  events: {
    onChange: "bevelo-change",
    onInvalid: "bevelo-invalid",
    onOpenPicker: "bevelo-open-picker",
  },
  compose: ({ part }) => [part("root", [part("input"), part("picker", [part("picker-icon", ["▾"])])])],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-date-input": InstanceType<typeof UiDateInputElement>;
  }
}
