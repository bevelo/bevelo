// The Vue adapter for `Button`: the primitive owns the
// press machine, the attributes and the parts; Vue owns every element.
//
// `onClick` is a function prop rather than an event: a promise it returns keeps
// the button pending until it settles, and an emitted event cannot hand a
// return value back.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { PropType } from "vue";
import { buttonPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";
import { vueOptions } from "./options";

const schema = vueOptions(buttonPrimitive);
const { click: _click, ...emits } = schema.emits;

/** The press handler: the event and its details; a returned promise holds the pending state. */
export type ButtonPressHandler = NonNullable<NonNullable<Parameters<typeof buttonPrimitive>[0]>["onClick"]>;

export const Button = defineComponent({
  name: "Button",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, default: "" },
    disabled: { type: Boolean, default: false },
    focusableWhenDisabled: { type: Boolean, required: false },
    type: { type: String, required: false },
    variant: { type: String, required: false },
    onClick: { type: Function as PropType<ButtonPressHandler>, required: false },
  },
  emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      buttonPrimitive,
      schema.bind(props, () => ({ onClick: props.onClick })),
    );

    return () => {
      const host: Record<string, unknown> = { ...attrs };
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
        handle,
        "content",
        { key: "content" },
        hasSlot ? slotContent : undefined,
      );
      const text = description !== undefined
        ? descriptionNodes(description)
        : props.label === ""
          ? undefined
          : props.label;
      // `contentSlot: false` is the single-element button: the slot nodes take
      // the label's place directly inside it.
      if (contentPart === null) {
        return renderPart(handle, "root", host, description === undefined && hasSlot ? slotContent : text);
      }
      return renderPart(handle, "root", host, [contentPart, text]);
    };
  },
});

/** Props for `Button`. */
export type ButtonProps = InstanceType<typeof Button>["$props"];
