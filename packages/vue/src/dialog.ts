// The Vue adapter for `Dialog` on the headless path: Core owns the open graph,
// dismissal policy, focus trap, scroll lock, and stacking; Vue owns the elements.
//
// `v-model` (or `v-model:open`) is the open state. The default slot is the
// content; `title` and `description` slots replace those texts.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import { usePrimitive } from "./headless";
import { vueOptions } from "./options";
import { renderDialogSurface } from "./dialog-view";

const schema = vueOptions(dialogPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

export const Dialog = defineComponent({
  name: "Dialog",
  inheritAttrs: false,
  props: {
    ...schema.props,
    modal: { type: Boolean, default: true },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Dialog" },
    id: { type: String, default: "" },
    description: { type: String, default: "" },
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(
      dialogPrimitive,
      schema.bind(props, () => ({ dismissible: props.dismissible ?? true })),
    );
    return () => renderDialogSurface(handle, props, attrs, slots, false);
  },
});

/** Props for `Dialog`. */
export type DialogProps = InstanceType<typeof Dialog>["$props"];
