// <ui-date-input> — strict custom element: a typed date field that parses the
// locale's order, with an optional picker button (`pickable`) that reports
// `ui-open-picker`. Form-associated: the date is submitted as `YYYY-MM-DD`.
//
// @experimental — the distribution's shape may change in any minor release.

import { dateInputPrimitive } from "@bevelo/core/primitives/date-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiDateInputElement = defineStrictElement(dateInputPrimitive, {
  tag: "ui-date-input",
  form: formField("value", "internal"),
  events: {
    onChange: "ui-change",
    onInvalid: "ui-invalid",
    onOpenPicker: "ui-open-picker",
  },
  compose: ({ part }) => [part("root", [part("input"), part("picker", [part("picker-icon", ["▾"])])])],
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-date-input": InstanceType<typeof UiDateInputElement>;
  }
}
