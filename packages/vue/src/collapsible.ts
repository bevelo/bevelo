// The Vue adapter for `Collapsible` on the headless path: the primitive owns
// the open machine and the disclosure wiring; Vue owns the elements. Slot
// children are the panel content; the description channel is honoured too.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { collapsiblePrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@ui-kit/core";

export const Collapsible = defineComponent({
  name: "Collapsible",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    variant: { type: String, default: "default" },
    label: { type: String, default: "" },
    id: { type: String, required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(collapsiblePrimitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      disabled: props.disabled,
      variant: props.variant,
      label: props.label,
      id: props.id,
      onOpenChange: attrs["onOpenChange"],
    }));
    return () => {
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? descriptionNodes(given) : undefined;
      const slotContent = slots.default?.();
      const content = description ?? (slotContent !== undefined && slotContent.length > 0 ? slotContent : undefined);
      const trigger = renderPart(handle as never, "trigger", { key: "trigger" }, props.label);
      const panel = renderPart(handle as never, "panel", { key: "panel" }, content as never);
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [trigger, panel]);
    };
  },
});

/** Props for `Collapsible`. */
export type CollapsibleProps = InstanceType<typeof Collapsible>["$props"];
