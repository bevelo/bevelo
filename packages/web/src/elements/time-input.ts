// <ui-time-input> — strict custom element: hour and minute segments, or one
// field with `single-field`. Form-associated: the time is submitted as
// `HH:MM` under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { timeInputPrimitive } from "@bevelo/core/primitives/time-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiTimeInputElement = defineStrictElement(timeInputPrimitive, {
  tag: "ui-time-input",
  form: formField("value"),
  events: {
    onChange: "ui-change",
  },
  compose: ({ part, instance }) => {
    if ((instance.get() as { singleField?: boolean }).singleField === true) {
      return [part("root", [part("input")])];
    }
    return [
      part("root", [
        part("input-segment", [], {}, { index: 0 }),
        part("separator", [":"]),
        part("input-segment", [], {}, { index: 1 }),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-time-input": InstanceType<typeof UiTimeInputElement>;
  }
}
