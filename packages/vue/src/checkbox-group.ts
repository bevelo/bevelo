// The Vue adapter for `CheckboxGroup` on the headless path: the primitive owns
// the value-set machine and the roving tab stop; Vue owns the elements and
// focus movement. The chained keydown runs after the primitive's, so the
// active id already names the box to focus.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { checkboxGroupPrimitive } from "@bevelo/core";
import type { CheckboxGroupItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

export const CheckboxGroup = defineComponent({
  name: "CheckboxGroup",
  inheritAttrs: false,
  props: {
    value: { type: Array, required: false },
    defaultValue: { type: Array, required: false },
    label: { type: String, default: "" },
    items: { type: Array, default: () => [] },
    orientation: { type: String, default: "vertical" },
    disabled: { type: Boolean, default: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(checkboxGroupPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      label: props.label,
      items: props.items,
      orientation: props.orientation,
      disabled: props.disabled,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    return () => {
      const rows = (props.items as readonly CheckboxGroupItem[]).map((item, index) => {
        const address = { index };
        const mark = renderPart(handle as never, "indicator", { key: "mark" }, undefined, address);
        const control = renderPart(
          handle as never,
          "checkbox",
          { key: "checkbox" },
          [mark],
          address,
        );
        const text = renderPart(handle as never, "label", { key: "label" }, item.label, address);
        return renderPart(handle as never, "item", { key: item.id }, [control, text], address);
      });
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `CheckboxGroup`. */
export type CheckboxGroupProps = InstanceType<typeof CheckboxGroup>["$props"];
