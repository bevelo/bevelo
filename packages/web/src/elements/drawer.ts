// <bevelo-drawer> — strict custom element: the dialog family's modal panel sliding
// from a side, with swipe-to-dismiss. The backdrop and panel portal into the
// layer root; light-DOM children are the panel content. Open it with
// `<bevelo-drawer-trigger>` or the `open` attribute.
//
// @experimental — the distribution's shape may change in any minor release.

import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import { defineStrictElement, portalled } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";

export const UiDrawerElement = defineStrictElement(drawerPrimitive, {
  tag: "bevelo-drawer",
  events: {
    onOpenChange: "bevelo-open-change",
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
  tag: "bevelo-drawer-trigger",
  targetSelector: "bevelo-drawer",
});

export const UiDrawerCloseElement = defineOverlayCloseElement({
  tag: "bevelo-drawer-close",
  targetSelector: "bevelo-drawer",
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-drawer": InstanceType<typeof UiDrawerElement>;
    "bevelo-drawer-trigger": InstanceType<typeof UiDrawerTriggerElement>;
    "bevelo-drawer-close": InstanceType<typeof UiDrawerCloseElement>;
  }
}
