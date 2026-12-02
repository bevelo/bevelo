// The Vue adapter for `Spinner` on the headless path: the primitive owns the
// role and the name; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { spinnerPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(spinnerPrimitive);

export const Spinner = defineComponent({
  name: "Spinner",
  inheritAttrs: false,
  props: {
    ...schema.props,
    size: { type: [Number, String], required: false },
    label: { type: String, required: false },
    decorative: { type: Boolean, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(spinnerPrimitive, schema.bind(props));
    return () =>
      renderPart(handle, "root", { ...attrs }, [
        renderPart(handle, "ring", { key: "ring" }),
      ]);
  },
});

/** Props for `Spinner`. */
export type SpinnerProps = InstanceType<typeof Spinner>["$props"];
