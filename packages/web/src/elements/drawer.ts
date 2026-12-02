// <ui-drawer> — strict custom element: the dialog family's modal panel sliding
// from a side, with swipe-to-dismiss. The backdrop and panel portal into the
// layer root; light-DOM children are the panel content. Open it with
// `<ui-drawer-trigger>` or the `open` attribute.
//
// @experimental — the distribution's shape may change in any minor release.

import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import { defineStrictElement, portalled } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";

export const UiDrawerElement = defineStrictElement(drawerPrimitive, {
  tag: "ui-drawer",
  events: {
    onOpenChange: "ui-open-change",
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    const description = typeof options.description === "string" ? options.description : "";
    const root = part("root", [
      part("handle"),
      part("title", [label]),
      part("description", [description]),
      part("content", slot),
      part("panel-content"),
      part("close", ["×"]),
    ]);
    return [portalled(part("backdrop")), portalled(root)];
  },
});

export const UiDrawerTriggerElement = defineOverlayTriggerElement({
  tag: "ui-drawer-trigger",
  targetSelector: "ui-drawer",
});

export const UiDrawerCloseElement = defineOverlayCloseElement({
  tag: "ui-drawer-close",
  targetSelector: "ui-drawer",
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-drawer": InstanceType<typeof UiDrawerElement>;
    "ui-drawer-trigger": InstanceType<typeof UiDrawerTriggerElement>;
    "ui-drawer-close": InstanceType<typeof UiDrawerCloseElement>;
  }
}
