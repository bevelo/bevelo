// The Vue adapter for `Separator` on the headless path: the primitive owns the
// role, orientation and name; Vue owns the one element. No container — a
// separator sits between inline areas and a wrapper would add a block node.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { separatorPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(separatorPrimitive);

export const Separator = defineComponent({
  name: "Separator",
  inheritAttrs: false,
  props: {
    ...schema.props,
    orientation: { type: String, required: false },
    decorative: { type: Boolean, required: false },
    label: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(separatorPrimitive, schema.bind(props));
    return () => renderPart(handle, "root", { ...attrs });
  },
});

/** Props for `Separator`. */
export type SeparatorProps = InstanceType<typeof Separator>["$props"];
