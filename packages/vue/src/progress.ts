// The Vue adapter for `Progress` on the headless path: the primitive owns the
// range, the clamp and the ARIA; Vue owns the elements. The composition is the
// React one's: label, then track with the bar inside it, then the readout.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { progressPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Progress = defineComponent({
  name: "Progress",
  inheritAttrs: false,
  props: {
    value: { type: Number, required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    label: { type: String, required: false },
    valueText: { type: String, required: false },
    showValue: { type: Boolean, required: false },
    showLabel: { type: Boolean, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(progressPrimitive, () => ({
      value: props.value,
      min: props.min,
      max: props.max,
      label: props.label,
      valueText: props.valueText,
      showValue: props.showValue,
      showLabel: props.showLabel,
    }));
    return () => {
      const state = handle.state as { label?: string; shown?: string };
      const bar = renderPart(handle as never, "bar", { key: "bar" });
      const track = renderPart(handle as never, "track", { key: "track" }, [bar].filter(Boolean) as never);
      return renderPart(handle as never, "root", { ...attrs }, [
        renderPart(handle as never, "label", { key: "label" }, state.label ?? "Progress"),
        track,
        renderPart(handle as never, "value", { key: "value" }, state.shown ?? ""),
      ]);
    };
  },
});

/** Props for `Progress`. */
export type ProgressProps = InstanceType<typeof Progress>["$props"];
