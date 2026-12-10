// The Vue adapter for `Toggle`: the primitive owns the
// pressed machine; Vue owns the elements. The icon is decoration whenever
// something else names the button.
//
// @stable — follows semver.

import type { PropType, VNodeChild } from "vue";
import { defineComponent } from "vue";
import { togglePrimitive } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";
import { contentOf } from "./vue-helpers";

const schema = vueOptions(togglePrimitive, {
  modelValue: ["pressed", "onChange"],
  pressed: ["pressed", "onChange"],
});

export const Toggle = defineComponent({
  name: "Toggle",
  inheritAttrs: false,
  props: {
    ...schema.props,
    icon: { type: [Array, String, Object] as PropType<VNodeChild | readonly Child[]>, required: false },
    label: { type: String, required: false },
    pressed: { type: Boolean, required: false, default: undefined },
    defaultPressed: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    ariaLabel: { type: String, default: "" },
    labelledBy: { type: String, default: "" },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(togglePrimitive, schema.bind(props, () => ({
      label: props.label ?? "",
    })));
    return () => {
      const icon = contentOf(props.icon);
      const iconPart = icon !== undefined
        ? renderPart(handle, "icon", { key: "icon" }, icon)
        : null;
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [iconPart, props.label ?? ""]);
    };
  },
});

/** Props for `Toggle`. */
export type ToggleProps = InstanceType<typeof Toggle>["$props"];
