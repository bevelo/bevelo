// The Vue adapter for `Toggle` on the headless path: the primitive owns the
// pressed machine; Vue owns the elements. The icon is decoration whenever
// something else names the button.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { togglePrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";

const schema = vueOptions(togglePrimitive, {
  modelValue: ["pressed", "onChange"],
  pressed: ["pressed", "onChange"],
});

export const Toggle = defineComponent({
  name: "Toggle",
  inheritAttrs: false,
  props: {
    ...schema.props,
    icon: { type: [Array, String, Object], required: false },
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
      let icon = props.icon as unknown;
      if (isDescriptionList(icon)) {
        icon = descriptionNodes(icon as readonly Child[]);
      }
      const iconPart = icon !== undefined
        ? renderPart(handle, "icon", { key: "icon" }, icon as never)
        : null;
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [iconPart, props.label ?? ""]);
    };
  },
});

/** Props for `Toggle`. */
export type ToggleProps = InstanceType<typeof Toggle>["$props"];
