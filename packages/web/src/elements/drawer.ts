// <bevelo-drawer> — strict custom element: the dialog family's modal panel sliding
// from a side, with swipe-to-dismiss. The backdrop and panel portal into the
// layer root; light-DOM children are the panel content. Open it with
// `<bevelo-drawer-trigger>` or the `open` attribute.
//
// @stable — follows semver.

import { drawerPrimitive } from "@bevelo/core/primitives/drawer";
import { defineStrictElement, portalled } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";
import { overlayController } from "../strict/overlay-controller";
import type { OverlayControllerProperties } from "../strict/overlay-controller";

export const UiDrawerElement = defineStrictElement(drawerPrimitive, {
  tag: "bevelo-drawer",
  bind: (host) => drawerOverlay.bind(host),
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

const drawerOverlay = overlayController((api: { open(): void; closeWith(reason: string): void }, open, reason) => {
  if (open) api.open();
  else api.closeWith(reason);
});
drawerOverlay.install(UiDrawerElement);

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
    "bevelo-drawer": InstanceType<typeof UiDrawerElement> & OverlayControllerProperties;
    "bevelo-drawer-trigger": InstanceType<typeof UiDrawerTriggerElement>;
    "bevelo-drawer-close": InstanceType<typeof UiDrawerCloseElement>;
  }
}
