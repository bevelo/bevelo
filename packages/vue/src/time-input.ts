// The Vue adapter for `TimeInput` on the headless path: the primitive owns the
// segments and their validity; the wrapper composes hour, separator and minute
// segments, or the single-field input when `singleField` is set.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { timeInputPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(timeInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const TimeInput = defineComponent({
  name: "TimeInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    minuteStep: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "Time" },
    hour12: { type: Boolean, default: false },
    singleField: { type: Boolean, default: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(timeInputPrimitive, schema.bind(props));

    return () => {
      const state = handle.state as unknown as { singleField?: boolean };
      const host: Record<string, unknown> = { ...attrs };
      if (state.singleField === true) {
        return renderPart(handle, "root", host, [
          renderPart(handle, "input", { key: "input" }),
        ]);
      }
      return renderPart(handle, "root", host, [
        renderPart(handle, "input-segment", { key: "hour" }, undefined, { index: 0 }),
        renderPart(handle, "separator", { key: "separator" }, ":"),
        renderPart(handle, "input-segment", { key: "minute" }, undefined, { index: 1 }),
      ]);
    };
  },
});

/** Props for `TimeInput`. */
export type TimeInputProps = InstanceType<typeof TimeInput>["$props"];
