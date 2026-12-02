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
import { vueOptions } from "./options";

const schema = vueOptions(checkboxGroupPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const CheckboxGroup = defineComponent({
  name: "CheckboxGroup",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: Array, required: false },
    defaultValue: { type: Array, required: false },
    label: { type: String, default: "" },
    items: { type: Array, default: () => [] },
    orientation: { type: String, default: "vertical" },
    disabled: { type: Boolean, default: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(checkboxGroupPrimitive, schema.bind(props));

    return () => {
      const rows = (props.items as readonly CheckboxGroupItem[]).map((item, index) => {
        const address = { index };
        const mark = renderPart(handle, "indicator", { key: "mark" }, undefined, address);
        const control = renderPart(
          handle,
          "checkbox",
          { key: "checkbox" },
          [mark],
          address,
        );
        const text = renderPart(handle, "label", { key: "label" }, item.label, address);
        return renderPart(handle, "item", { key: item.id }, [control, text], address);
      });
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, rows);
    };
  },
});

/** Props for `CheckboxGroup`. */
export type CheckboxGroupProps = InstanceType<typeof CheckboxGroup>["$props"];
