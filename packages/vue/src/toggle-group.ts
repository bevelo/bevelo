// The Vue adapter for `ToggleGroup`: the primitive owns
// the pressed-set machine and the roving tab stop; Vue owns the elements,
// focus movement, and the RTL arrow swap. Under dir=rtl a horizontal group's
// arrows swap meaning, so the capture-phase handler moves the tab stop itself
// and keeps the event from reaching the primitive's left-to-right arrows.
//
// @stable — follows semver.

import type { PropType } from "vue";
import { defineComponent } from "vue";
import { toggleGroupPrimitive } from "@bevelo/core";
import type { PrimitiveToggleGroupItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";
import { hostAttrs } from "./vue-helpers";

const schema = vueOptions(toggleGroupPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_DEFAULT: readonly never[] = [];

export const ToggleGroup = defineComponent({
  name: "ToggleGroup",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    type: { type: String, default: "single" },
    orientation: { type: String, default: "horizontal" },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, required: false },
    items: { type: Array as PropType<readonly PrimitiveToggleGroupItem[]>, default: () => [] },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(toggleGroupPrimitive, schema.bind(props, () => ({
      defaultValue: props.defaultValue ?? EMPTY_DEFAULT,
    })));
    return () => {
      const rows = props.items.map((item, index) => {
        const icon = renderPart(
          handle,
          "icon",
          { key: "icon" },
          item.icon === undefined || item.icon.length === 0 ? undefined : (descriptionNodes(item.icon)),
          { index },
        );
        return renderPart(handle, "toggle", { key: item.value }, [icon, item.label], { index });
      });
      const host = hostAttrs(attrs);
      return renderPart(handle, "root", host, rows);
    };
  },
});

/** Props for `ToggleGroup`. */
export type ToggleGroupProps = InstanceType<typeof ToggleGroup>["$props"];
