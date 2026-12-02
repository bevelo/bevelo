// The Vue adapter for `Collapsible`: the primitive owns
// the open machine and the disclosure wiring; Vue owns the elements. Slot
// children are the panel content; the description channel is honoured too.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { collapsiblePrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";

/** The imperative half of a `Collapsible`, exposed on the component instance as `api`. */
export interface CollapsibleApi {
  open(): void;
  close(): void;
  toggle(): void;
  setOpen(open: boolean): void;
}

const schema = vueOptions(collapsiblePrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

export const Collapsible = defineComponent({
  name: "Collapsible",
  inheritAttrs: false,
  props: {
    ...schema.props,
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    variant: { type: String, default: "default" },
    label: { type: String, default: "" },
    id: { type: String, required: false },
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(collapsiblePrimitive, schema.bind(props));
    const raw = handle.api as unknown as { isOpen(): boolean; setOpen(next: boolean): void };
    const api: CollapsibleApi = {
      open: () => raw.setOpen(true),
      close: () => raw.setOpen(false),
      toggle: () => raw.setOpen(!raw.isOpen()),
      setOpen: (next) => raw.setOpen(next),
    };
    expose({ api });
    return () => {
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? descriptionNodes(given) : undefined;
      const slotContent = slots.default?.();
      const content = description ?? (slotContent !== undefined && slotContent.length > 0 ? slotContent : undefined);
      const trigger = renderPart(handle, "trigger", { key: "trigger" }, props.label);
      const panel = renderPart(handle, "panel", { key: "panel" }, content);
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [trigger, panel]);
    };
  },
});

/** Props for `Collapsible`. */
export type CollapsibleProps = InstanceType<typeof Collapsible>["$props"];
