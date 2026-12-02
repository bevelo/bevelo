// The Vue adapter for `Meter` on the headless path: the primitive owns the
// range and the low/high/optimum semantics; Vue owns the elements. Same
// composition as Progress minus the readout.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { meterPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(meterPrimitive);

export const Meter = defineComponent({
  name: "Meter",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(meterPrimitive, schema.bind(props));
    return () => {
      const state = handle.state as { label?: string };
      const bar = renderPart(handle, "bar", { key: "bar" });
      const track = renderPart(handle, "track", { key: "track" }, [bar].filter(Boolean));
      return renderPart(handle, "root", { ...attrs }, [
        renderPart(handle, "label", { key: "label" }, state.label ?? "Meter"),
        track,
      ]);
    };
  },
});

/** Props for `Meter`. */
export type MeterProps = InstanceType<typeof Meter>["$props"];
