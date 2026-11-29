// The Vue adapter for `Badge` on the headless path: the primitive owns the
// variant and the dot; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { badgePrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const Badge = defineComponent({
  name: "Badge",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    variant: { type: String, required: false },
    size: { type: String, required: false },
    dot: { type: Boolean, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(badgePrimitive, () => ({
      label: props.label,
      variant: props.variant,
      size: props.size,
      dot: props.dot,
    }));
    return () => {
      const state = handle.state as { label?: string };
      const slotContent = slots.default?.();
      const text = slotContent !== undefined && slotContent.length > 0 ? slotContent : state.label ?? "";
      return renderPart(handle as never, "root", { ...attrs }, [
        renderPart(handle as never, "dot", { key: "dot" }),
        text as never,
      ]);
    };
  },
});

/** Props for `Badge`. */
export type BadgeProps = InstanceType<typeof Badge>["$props"];
