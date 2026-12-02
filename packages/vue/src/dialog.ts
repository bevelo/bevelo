// The Vue adapter for `Dialog`: Core owns the open graph,
// dismissal policy, focus trap, scroll lock, and stacking; Vue owns the elements.
//
// `v-model` (or `v-model:open`) is the open state. The default slot is the
// content and receives `{ payload, close }`; `title` and `description` slots
// replace those texts. A `controller` (`createDialogController()`) opens it
// from anywhere, with a payload, and resolves with the value it closed with.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { Slots, SlotsType, VNodeChild } from "vue";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type { PrimitiveDialogApi, PrimitiveDialogReason } from "@bevelo/core/primitives/dialog";
import { usePrimitive } from "./headless";
import { vueOptions } from "./options";
import { renderDialogSurface } from "./dialog-view";
import { controllerProp, createOverlayController, useOverlayController } from "./overlay-controller";
import type { OverlaySlotProps } from "./overlay-controller";

const schema = vueOptions(dialogPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

/** A controller for `Dialog`'s `controller` prop and its `v-overlay-trigger` triggers. */
export const createDialogController = createOverlayController;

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
    controller: controllerProp,
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    default?: (props: OverlaySlotProps) => VNodeChild;
    title?: () => VNodeChild;
    description?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots, expose }) {
    let api: PrimitiveDialogApi | undefined;
    const overlay = useOverlayController(props.controller, {
      isOpen: () => api?.isOpen() ?? false,
      request: (open, reason) => {
        if (open) api?.open(reason as PrimitiveDialogReason);
        else api?.close(reason as PrimitiveDialogReason);
      },
    });
    const handle = usePrimitive(
      dialogPrimitive,
      overlay.bind(schema.bind(props, () => ({ dismissible: props.dismissible ?? true }))),
    );
    api = handle.api;
    overlay.connection.attach();
    expose({ api });
    return () => renderDialogSurface(handle, props, attrs, slots as Slots, false, overlay.slotProps());
  },
});

/** Props for `Dialog`. */
export type DialogProps = InstanceType<typeof Dialog>["$props"];
