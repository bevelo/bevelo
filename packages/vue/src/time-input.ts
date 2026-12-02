// The Vue adapter for `TimeInput` on the headless path: the primitive owns the
// segments and their validity; the wrapper composes hour, separator and minute
// segments, or the single-field input when `singleField` is set.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { timeInputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const TimeInput = defineComponent({
  name: "TimeInput",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    minuteStep: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "Time" },
    hour12: { type: Boolean, default: false },
    singleField: { type: Boolean, default: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(timeInputPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      minuteStep: props.minuteStep,
      disabled: props.disabled,
      readOnly: props.readOnly,
      label: props.label,
      hour12: props.hour12,
      singleField: props.singleField,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    return () => {
      const state = handle.state as unknown as { singleField?: boolean };
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      if (state.singleField === true) {
        return renderPart(handle as never, "root", host, [
          renderPart(handle as never, "input", { key: "input" }),
        ]);
      }
      return renderPart(handle as never, "root", host, [
        renderPart(handle as never, "input-segment", { key: "hour" }, undefined, { index: 0 }),
        renderPart(handle as never, "separator", { key: "separator" }, ":"),
        renderPart(handle as never, "input-segment", { key: "minute" }, undefined, { index: 1 }),
      ]);
    };
  },
});

/** Props for `TimeInput`. */
export type TimeInputProps = InstanceType<typeof TimeInput>["$props"];
