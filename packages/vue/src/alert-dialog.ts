// The Vue adapter for `AlertDialog` on the headless path: the alert member of
// the dialog family, with its generated confirm/cancel actions.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import { DialogSurface } from "./dialog-view";

export const AlertDialog = defineComponent({
  name: "AlertDialog",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Alert" },
    id: { type: String, default: "" },
    description: { type: String, default: "" },
    confirmLabel: { type: String, required: false },
    cancelLabel: { type: String, required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        DialogSurface,
        {
          ...props,
          ...attrs,
          alert: true,
        } as never,
        slots,
      );
  },
});

/** Props for `AlertDialog`. */
export type AlertDialogProps = InstanceType<typeof AlertDialog>["$props"];
