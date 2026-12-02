// The Vue adapter for `Drawer` on the headless path: the primitive owns the
// open graph, dismissal policy and the swipe machine; the core modal-panel
// binding owns the layer, focus trap, inert page and scroll lock; Vue owns
// the panel and the grabber's pointer capture.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import { usePrimitive, renderPart } from "./headless";
import { isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";

export const Drawer = defineComponent({
  name: "Drawer",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    modal: { type: Boolean, default: true },
    dismissible: { type: Boolean, required: false, default: undefined },
    initialFocus: { type: String, default: "first" },
    label: { type: String, default: "Drawer" },
    id: { type: String, required: false },
    description: { type: String, default: "" },
    children: { type: Array, required: false },
    side: { type: String, default: "right" },
    size: { type: Number, default: 0 },
    swipeToDismiss: { type: Boolean, default: true },
    handleLabel: { type: String, default: "Drag to close" },
    closeLabel: { type: String, default: "Close" },
    dismissThreshold: { type: Number, required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(drawerPrimitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      modal: props.modal,
      dismissible: props.dismissible ?? true,
      initialFocus: props.initialFocus,
      label: props.label,
      id: props.id,
      description: props.description,
      side: props.side,
      size: props.size,
      swipeToDismiss: props.swipeToDismiss,
      handleLabel: props.handleLabel,
      closeLabel: props.closeLabel,
      dismissThreshold: props.dismissThreshold,
      reducedMotion: props.reducedMotion,
      onOpenChange: attrs["onOpenChange"],
    }));

    return () => {
      void handle.revision.value;
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      const content = renderPart(handle as never, "content", { key: "content" },
        description === undefined ? (hostContent as never) : null);
      const panelContent = renderPart(handle as never, "panel-content", { key: "panel-content" });
      const title = renderPart(handle as never, "title", { key: "title" }, props.label);
      const descriptionPart = renderPart(handle as never, "description", { key: "description" }, props.description);
      const grabber = renderPart(handle as never, "handle", { key: "handle" });
      const close = renderPart(handle as never, "close", { key: "close" }, "×");

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange" || key === "ref") continue;
        host[key] = value;
      }
      const panel = renderPart(handle as never, "root", host, [
        h(Fragment, null, [grabber, title, descriptionPart, content, panelContent, close] as never),
      ], { portal: true });
      const backdropPart = renderPart(handle as never, "backdrop", { key: "backdrop" }, undefined, { portal: true });
      return h(Fragment, null, [backdropPart, panel] as never);
    };
  },
});

/** Props for `Drawer`. */
export type DrawerProps = InstanceType<typeof Drawer>["$props"];
