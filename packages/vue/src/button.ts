// The Vue adapter for `Button` on the headless path: the primitive owns the
// press machine, the attributes and the parts; Vue owns every element.
//
// A host's `onClick`/`onPress` arrives in attrs (Vue treats undeclared `onX`
// props as listeners), so the wrapper lifts them into the primitive's options —
// the kernel's own alias resolution feeds either name to the one machine, and
// the handler receives the schema prop's arguments rather than a raw DOM event.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { buttonPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

/** Lifts a host listener out of attrs (supporting both camelCase and SFC kebab-case). */
function lift(attrs: Record<string, unknown>, name: string): unknown {
  const kebab = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return attrs[name] ?? attrs[kebab];
}

export const Button = defineComponent({
  name: "Button",
  inheritAttrs: false,
  props: {
    label: { type: String, default: "" },
    disabled: { type: Boolean, default: false },
    focusableWhenDisabled: { type: Boolean, required: false },
    type: { type: String, required: false },
    variant: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(buttonPrimitive, () => ({
      disabled: props.disabled,
      focusableWhenDisabled: props.focusableWhenDisabled,
      type: props.type,
      variant: props.variant,
      label: props.label,
      // The kernel wraps neither; it calls the handler with the press details.
      onClick: lift(attrs, "onClick"),
      onPress: lift(attrs, "onPress"),
    }));

    return () => {
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        // Listeners the machine owns must not also bind as native listeners.
        if (key === "onClick" || key === "onPress" || key === "on-click" || key === "on-press") {
          continue;
        }
        host[key] = value;
      }
      // The children prop is the description channel when it is a Child list,
      // slot markup otherwise; the description wins over the label, as the
      // component documents.
      const given = (attrs as Record<string, unknown>)["children"] ??
        (props as unknown as Record<string, unknown>)["children"];
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hasSlot = slotContent !== undefined && slotContent.length > 0;
      // The content slot element renders the host's slot nodes; the label is
      // text beside it, never inside the slot.
      const contentPart = renderPart(
        handle as never,
        "content",
        { key: "content" },
        hasSlot ? slotContent : undefined,
      );
      const text = description !== undefined
        ? descriptionNodes(description)
        : props.label === ""
          ? undefined
          : props.label;
      return renderPart(handle as never, "root", host, [contentPart, text]);
    };
  },
});

/** Props for `Button`. */
export type ButtonProps = InstanceType<typeof Button>["$props"];
