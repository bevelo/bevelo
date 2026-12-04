// The Vue adapter for `Drawer`: the primitive owns the
// open graph, dismissal policy and the swipe machine; the core modal-panel
// binding owns the layer, focus trap, inert page and scroll lock; Vue owns
// the panel and the grabber's pointer capture.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import type { PrimitiveDrawerApi, PrimitiveDrawerDismissReason } from "@bevelo/core/primitives/drawer";
import { usePrimitive, renderPart } from "./headless";
import { isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";
import { controllerProp, createOverlayController, useOverlayController } from "./overlay-controller";

const schema = vueOptions(drawerPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

/**
 * A controller for `Drawer`'s `controller` prop: `open({ payload })` resolves
 * with the value the drawer closed with. The default slot receives
 * `{ payload, close }`.
 */
export const createDrawerController = createOverlayController;

export const Drawer = defineComponent({
  name: "Drawer",
  inheritAttrs: false,
  props: {
    ...schema.props,
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Drawer" },
    id: { type: String, required: false },
    description: { type: String, default: "" },
    children: { type: Array, required: false },
    side: { type: String, default: "bottom" },
    size: { type: Number, default: 0 },
    swipeToDismiss: { type: Boolean, default: true },
    handleLabel: { type: String, default: "Drag to close" },
    closeLabel: { type: String, default: "Close" },
    dismissThreshold: { type: Number, required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    controller: controllerProp,
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    let api: PrimitiveDrawerApi | undefined;
    const overlay = useOverlayController(props.controller, {
      isOpen: () => api?.isOpen() ?? false,
      request: (open, reason) => {
        if (open) api?.open();
        else api?.closeWith(reason as PrimitiveDrawerDismissReason);
      },
    });
    const handle = usePrimitive(drawerPrimitive, overlay.bind(schema.bind(props, () => ({
      dismissible: props.dismissible ?? true,
    }))));
    api = handle.api;
    overlay.connection.attach();
    expose({ api });

    return () => {
      void handle.revision.value;
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.(overlay.slotProps());
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      const content = renderPart(handle, "content", { key: "content" },
        description === undefined ? (hostContent) : null);
      const panelContent = renderPart(handle, "panel-content", { key: "panel-content" });
      const title = renderPart(handle, "title", { key: "title" }, props.label);
      const descriptionPart = renderPart(handle, "description", { key: "description" }, props.description);
      const grabber = renderPart(handle, "handle", { key: "handle" });
      const close = renderPart(handle, "close", { key: "close" }, "×");

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      const panel = renderPart(handle, "root", host, [
        h(Fragment, null, [grabber, title, descriptionPart, content, panelContent, close]),
      ], { portal: true });
      const backdropPart = renderPart(handle, "backdrop", { key: "backdrop" }, undefined, { portal: true });
      return h(Fragment, null, [backdropPart, panel]);
    };
  },
});

/** Props for `Drawer`. */
export type DrawerProps = InstanceType<typeof Drawer>["$props"];
