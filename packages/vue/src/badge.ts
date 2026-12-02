// The Vue adapter for `Badge` on the headless path: the primitive owns the
// variant and the dot; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { badgePrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(badgePrimitive);

export const Badge = defineComponent({
  name: "Badge",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    variant: { type: String, required: false },
    size: { type: String, required: false },
    dot: { type: Boolean, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(badgePrimitive, schema.bind(props));
    return () => {
      const state = handle.state as { label?: string };
      const slotContent = slots.default?.();
      const text = slotContent !== undefined && slotContent.length > 0 ? slotContent : state.label ?? "";
      return renderPart(handle, "root", { ...attrs }, [
        renderPart(handle, "dot", { key: "dot" }),
        text,
      ]);
    };
  },
});

/** Props for `Badge`. */
export type BadgeProps = InstanceType<typeof Badge>["$props"];
