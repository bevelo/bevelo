// <bevelo-time-input> — strict custom element: hour and minute segments, or one
// field with `single-field`. Form-associated: the time is submitted as
// `HH:MM` (`HH:MM:00` with `granularity="second"`) under the host's `name`.
//
// `hour-cycle="12"` shows a 12-hour clock with the AM/PM button, as `hour12`
// does. `value` and `default-value` take `HH:MM` text as well as a time.
//
// @stable — follows semver.

import { timeInputPrimitive } from "@bevelo/core/primitives/time-input";
import { parseTimeText, timeValueText } from "@bevelo/core";
import type { TimeValue } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { FormAssociation } from "../strict/element";

function toTime(input: unknown): TimeValue | undefined {
  if (typeof input === "string") return parseTimeText(input);
  return input === null ? undefined : (input as TimeValue | undefined);
}

const timeField: FormAssociation = {
  value: (instance) => {
    const options = instance.options() as { value?: TimeValue; granularity?: string };
    const value = options.value ?? (instance.get() as { value?: TimeValue }).value;
    const text = timeValueText(value, options.granularity === "second");
    return text === "" ? null : text;
  },
};

export const UiTimeInputElement = defineStrictElement(timeInputPrimitive, {
  tag: "bevelo-time-input",
  form: timeField,
  bindings: { value: "text", defaultValue: "text", hourCycle: "number", granularity: "text", required: "boolean" },
  events: {
    onChange: "bevelo-change",
  },
  mapOptions: (options) => ({
    ...options,
    value: toTime(options.value),
    defaultValue: toTime(options.defaultValue),
    hour12: options.hour12 === true || options.hourCycle === 12,
  }),
  compose: ({ part, instance }) => {
    if ((instance.get() as { singleField?: boolean }).singleField === true) {
      return [part("root", [part("input")])];
    }
    const period = (instance.part("period")?.state as { period?: string } | undefined)?.period ?? "AM";
    return [
      part("root", [
        part("input-segment", [], {}, { index: 0 }),
        part("separator", [":"]),
        part("input-segment", [], {}, { index: 1 }),
        part("period", [period]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-time-input": InstanceType<typeof UiTimeInputElement>;
  }
}
