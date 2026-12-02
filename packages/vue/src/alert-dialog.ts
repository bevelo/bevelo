// The Vue adapter for `AlertDialog` on the headless path: the alert member of
// the dialog family, with its generated confirm/cancel actions.
//
// `v-model` (or `v-model:open`) is the open state; `confirm` and `cancel` are
// events.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { usePrimitive } from "./headless";
import { vueOptions } from "./options";
import { renderDialogSurface } from "./dialog-view";

const schema = vueOptions(alertDialogPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

export const AlertDialog = defineComponent({
  name: "AlertDialog",
  inheritAttrs: false,
  props: {
    ...schema.props,
    modal: { type: Boolean, default: true },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Alert" },
    id: { type: String, default: "" },
    description: { type: String, default: "" },
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      alertDialogPrimitive,
      schema.bind(props, () => ({ dismissible: props.dismissible ?? false })),
    );
    return () => renderDialogSurface(handle, props, attrs, slots, true);
  },
});

/** Props for `AlertDialog`. */
export type AlertDialogProps = InstanceType<typeof AlertDialog>["$props"];
