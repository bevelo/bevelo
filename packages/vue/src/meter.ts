// The Vue adapter for `Meter` on the headless path: the primitive owns the
// range and the low/high/optimum semantics; Vue owns the elements. Same
// composition as Progress minus the readout.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { meterPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const Meter = defineComponent({
  name: "Meter",
  inheritAttrs: false,
  props: {
    value: { type: Number, required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    low: { type: Number, required: false },
    high: { type: Number, required: false },
    optimum: { type: Number, required: false },
    label: { type: String, required: false },
    valueText: { type: String, required: false },
    showLabel: { type: Boolean, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(meterPrimitive, () => ({
      value: props.value,
      min: props.min,
      max: props.max,
      low: props.low,
      high: props.high,
      optimum: props.optimum,
      label: props.label,
      valueText: props.valueText,
      showLabel: props.showLabel,
    }));
    return () => {
      const state = handle.state as { label?: string };
      const bar = renderPart(handle as never, "bar", { key: "bar" });
      const track = renderPart(handle as never, "track", { key: "track" }, [bar].filter(Boolean) as never);
      return renderPart(handle as never, "root", { ...attrs }, [
        renderPart(handle as never, "label", { key: "label" }, state.label ?? "Meter"),
        track,
      ]);
    };
  },
});

/** Props for `Meter`. */
export type MeterProps = InstanceType<typeof Meter>["$props"];
