// The Vue adapter for `Separator` on the headless path: the primitive owns the
// role, orientation and name; Vue owns the one element. No container — a
// separator sits between inline areas and a wrapper would add a block node.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { separatorPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

export const Separator = defineComponent({
  name: "Separator",
  inheritAttrs: false,
  props: {
    orientation: { type: String, required: false },
    decorative: { type: Boolean, required: false },
    label: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(separatorPrimitive, () => ({
      orientation: props.orientation,
      decorative: props.decorative,
      label: props.label,
    }));
    return () => renderPart(handle as never, "root", { ...attrs });
  },
});

/** Props for `Separator`. */
export type SeparatorProps = InstanceType<typeof Separator>["$props"];
