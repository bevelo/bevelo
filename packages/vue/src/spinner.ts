// The Vue adapter for `Spinner` on the headless path: the primitive owns the
// role and the name; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { spinnerPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const Spinner = defineComponent({
  name: "Spinner",
  inheritAttrs: false,
  props: {
    size: { type: [Number, String], required: false },
    label: { type: String, required: false },
    decorative: { type: Boolean, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(spinnerPrimitive, () => ({
      size: props.size,
      label: props.label,
      decorative: props.decorative,
    }));
    return () =>
      renderPart(handle as never, "root", { ...attrs }, [
        renderPart(handle as never, "ring", { key: "ring" }),
      ]);
  },
});

/** Props for `Spinner`. */
export type SpinnerProps = InstanceType<typeof Spinner>["$props"];
