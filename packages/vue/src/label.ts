// The Vue adapter for `Label` on the headless path: the primitive owns the
// control association and the required marker; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { labelPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(labelPrimitive);

export const Label = defineComponent({
  name: "Label",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    for: { type: String, required: false },
    required: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(labelPrimitive, schema.bind(props));
    return () => {
      const state = handle.state as { text?: string; marker?: string };
      const slotContent = slots.default?.();
      const text = slotContent !== undefined && slotContent.length > 0 ? slotContent : state.text ?? "";
      return renderPart(handle, "root", { ...attrs }, [
        text,
        renderPart(handle, "marker", { key: "marker" }, state.marker ?? "*"),
      ]);
    };
  },
});

/** Props for `Label`. */
export type LabelProps = InstanceType<typeof Label>["$props"];
