// The Vue adapter for `SegmentedControl` on the headless path: the primitive
// owns the selection machine and the roving tab stop; Vue owns the elements
// and focus movement. The chained keydown runs after the primitive's, so a
// prevented default means the tab stop already names the segment to focus.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { segmentedControlPrimitive } from "@ui-kit/core";
import type { PrimitiveSegmentedControlItem } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const SegmentedControl = defineComponent({
  name: "SegmentedControl",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    orientation: { type: String, default: "horizontal" },
    label: { type: String, default: "" },
    items: { type: Array, default: () => [] },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(segmentedControlPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue ?? "",
      disabled: props.disabled,
      orientation: props.orientation,
      label: props.label,
      items: props.items,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    return () => {
      const rows = (props.items as readonly PrimitiveSegmentedControlItem[]).map((item, index) =>
        renderPart(handle as never, "control-item", { key: item.value }, item.label, { index }),
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `SegmentedControl`. */
export type SegmentedControlProps = InstanceType<typeof SegmentedControl>["$props"];
