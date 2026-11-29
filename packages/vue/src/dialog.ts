// The Vue adapter for `Dialog` on the headless path: Core owns the open graph,
// dismissal policy, focus trap, scroll lock, and stacking; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import { DialogSurface } from "./dialog-view";

export const Dialog = defineComponent({
  name: "Dialog",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Dialog" },
    id: { type: String, default: "" },
    description: { type: String, default: "" },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        DialogSurface,
        {
          ...props,
          ...attrs,
          alert: false,
        } as never,
        slots,
      );
  },
});

/** Props for `Dialog`. */
export type DialogProps = InstanceType<typeof Dialog>["$props"];
