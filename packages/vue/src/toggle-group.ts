// The Vue adapter for `ToggleGroup` on the headless path: the primitive owns
// the pressed-set machine and the roving tab stop; Vue owns the elements,
// focus movement, and the RTL arrow swap. Under dir=rtl a horizontal group's
// arrows swap meaning, so the capture-phase handler moves the tab stop itself
// and keeps the event from reaching the primitive's left-to-right arrows.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { toggleGroupPrimitive } from "@bevelo/core";
import type { PrimitiveToggleGroupItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_DEFAULT: readonly never[] = [];

export const ToggleGroup = defineComponent({
  name: "ToggleGroup",
  inheritAttrs: false,
  props: {
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    type: { type: String, default: "single" },
    orientation: { type: String, default: "horizontal" },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, required: false },
    items: { type: Array, default: () => [] },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(toggleGroupPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue ?? EMPTY_DEFAULT,
      type: props.type,
      orientation: props.orientation,
      disabled: props.disabled,
      items: props.items,
      label: props.label,
      id: props.id,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    return () => {
      const rows = (props.items as readonly PrimitiveToggleGroupItem[]).map((item, index) => {
        const icon = renderPart(
          handle as never,
          "icon",
          { key: "icon" },
          item.icon === undefined || item.icon.length === 0 ? undefined : (descriptionNodes(item.icon as never) as never),
          { index },
        );
        return renderPart(handle as never, "toggle", { key: item.value }, [icon, item.label], { index });
      });
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, rows as never);
    };
  },
});

/** Props for `ToggleGroup`. */
export type ToggleGroupProps = InstanceType<typeof ToggleGroup>["$props"];
