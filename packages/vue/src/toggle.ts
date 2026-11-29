// The Vue adapter for `Toggle` on the headless path: the primitive owns the
// pressed machine; Vue owns the elements. The icon is decoration whenever
// something else names the button.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { togglePrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@ui-kit/core";

export const Toggle = defineComponent({
  name: "Toggle",
  inheritAttrs: false,
  props: {
    icon: { type: [Array, String, Object], required: false },
    label: { type: String, required: false },
    pressed: { type: Boolean, required: false, default: undefined },
    defaultPressed: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    ariaLabel: { type: String, default: "" },
    labelledBy: { type: String, default: "" },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(togglePrimitive, () => ({
      pressed: props.pressed,
      defaultPressed: props.defaultPressed,
      disabled: props.disabled,
      label: props.label ?? "",
      ariaLabel: props.ariaLabel,
      labelledBy: props.labelledBy,
      onChange: attrs["onChange"],
      onPressedChange: attrs["onPressedChange"],
    }));
    return () => {
      let icon = props.icon as unknown;
      if (isDescriptionList(icon)) {
        icon = descriptionNodes(icon as readonly Child[]);
      }
      const iconPart = icon !== undefined
        ? renderPart(handle as never, "icon", { key: "icon" }, icon as never)
        : null;
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onPressedChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [iconPart, props.label ?? ""]);
    };
  },
});

/** Props for `Toggle`. */
export type ToggleProps = InstanceType<typeof Toggle>["$props"];
