// The Vue adapter for `TimeInput`: the primitive owns the
// segments and their validity; the wrapper composes hour, separator and minute
// segments, or the single-field input when `singleField` is set.
//
// A time arrives as a `TimeValue` or as `"HH:MM"` text. A host that speaks text
// hears text back: `change` and `update:modelValue` carry `"HH:MM"` (or `null`
// when cleared) whenever the value or default it passed was a string.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import type { PropType } from "vue";
import { parseTimeText, timeInputPrimitive, timeValueText } from "@bevelo/core";
import type { TimeValue } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(timeInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

type TimeInputValue = TimeValue | string | null | undefined;

/** The value a `TimeInput` reports: a time object in object mode, text or `null` in text mode. */
export type TimeInputChangeValue = TimeValue | string | null | undefined;

function toTime(input: TimeInputValue): TimeValue | undefined {
  if (input === undefined || input === null) return undefined;
  return typeof input === "string" ? parseTimeText(input) : input;
}

export const TimeInput = defineComponent({
  name: "TimeInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    modelValue: { type: [Object, String] as PropType<TimeInputValue>, default: undefined },
    value: { type: [Object, String] as PropType<TimeInputValue>, default: undefined },
    defaultValue: { type: [Object, String] as PropType<TimeInputValue>, default: undefined },
    minuteStep: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "Time" },
    hour12: { type: Boolean, default: undefined },
    /** `12` shows a 12-hour clock, `24` a 24-hour one; `hour12` wins when both are set. */
    hourCycle: { type: Number as PropType<12 | 24>, default: undefined },
    /** `"second"` submits `HH:MM:00`; the fields stay hour and minute. */
    granularity: { type: String as PropType<"hour" | "minute" | "second">, default: undefined },
    singleField: { type: Boolean, default: false },
    /** Form field name: a named time renders a hidden `HH:MM` input. */
    name: { type: String, default: undefined },
    required: { type: Boolean, default: false },
  },
  emits: {
    change: (_value: TimeInputChangeValue) => true,
    "update:modelValue": (_value: TimeInputChangeValue) => true,
    "update:value": (_value: TimeInputChangeValue) => true,
  },
  setup(props, { attrs, emit }) {
    const controlled = (): TimeInputValue => (props.modelValue !== undefined ? props.modelValue : props.value);
    const textMode = (): boolean => {
      const value = controlled();
      return typeof value === "string" || value === null || typeof props.defaultValue === "string";
    };
    const handle = usePrimitive(
      timeInputPrimitive,
      schema.bind(props, () => {
        const value = toTime(controlled());
        const defaultValue = toTime(props.defaultValue);
        return {
          value,
          defaultValue,
          hour12: props.hour12 ?? props.hourCycle === 12,
          onChange: (next: TimeValue | undefined) => {
            const reported = textMode() ? (next === undefined ? null : timeValueText(next)) : next;
            emit("change", reported);
            emit("update:modelValue", reported);
            emit("update:value", reported);
          },
        };
      }),
    );

    return () => {
      const state = handle.state as unknown as { singleField?: boolean; value?: TimeValue };
      const host: Record<string, unknown> = { ...attrs };
      const carrier =
        props.name === undefined
          ? null
          : h("input", {
              key: "carrier",
              type: "hidden",
              name: props.name,
              required: props.required || undefined,
              value: timeValueText(state.value, props.granularity === "second"),
            });
      if (state.singleField === true) {
        return renderPart(handle, "root", host, [renderPart(handle, "input", { key: "input" }), carrier]);
      }
      return renderPart(handle, "root", host, [
        renderPart(handle, "input-segment", { key: "hour" }, undefined, { index: 0 }),
        renderPart(handle, "separator", { key: "separator" }, ":"),
        renderPart(handle, "input-segment", { key: "minute" }, undefined, { index: 1 }),
        renderPart(
          handle,
          "period",
          { key: "period" },
          (handle.part("period")?.state as { period?: string } | undefined)?.period ?? "AM",
        ),
        carrier,
      ]);
    };
  },
});

/** Props for `TimeInput`. */
export type TimeInputProps = InstanceType<typeof TimeInput>["$props"];
