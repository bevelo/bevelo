// The Vue adapter for `Label` on the headless path: the primitive owns the
// control association and the required marker; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { labelPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const Label = defineComponent({
  name: "Label",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    for: { type: String, required: false },
    required: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(labelPrimitive, () => ({
      label: props.label,
      for: props.for,
      required: props.required,
      disabled: props.disabled,
    }));
    return () => {
      const state = handle.state as { text?: string; marker?: string };
      const slotContent = slots.default?.();
      const text = slotContent !== undefined && slotContent.length > 0 ? slotContent : state.text ?? "";
      return renderPart(handle as never, "root", { ...attrs }, [
        text as never,
        renderPart(handle as never, "marker", { key: "marker" }, state.marker ?? "*"),
      ]);
    };
  },
});

/** Props for `Label`. */
export type LabelProps = InstanceType<typeof Label>["$props"];
