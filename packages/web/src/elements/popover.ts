// <bevelo-popover> — strict custom element: the panel portals into the layer root,
// the anchored-panel binding owns position, presence and dismissal.
//
// @stable — follows semver.

import { popoverPrimitive } from "@bevelo/core/primitives/popover";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { defineOverlayTriggerElement } from "../strict/overlay-parts";
import { overlayController } from "../strict/overlay-controller";
import type { OverlayControllerProperties } from "../strict/overlay-controller";
import type { PortalContainerProperty } from "../strict/element";


function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiPopoverElement = defineStrictElement(popoverPrimitive, {
  tag: "bevelo-popover",
  bind: (host) => popoverOverlay.bind(host),
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    disabled: "boolean",
    modal: "boolean",
    placement: "text",
    offset: "number",
    label: "text",
  },
  events: {
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, slot }) => {
    const contentSlot = {
      tag: "div",
      key: "content",
      attrs: { "data-slot": "content" },
      children: [...slot] as unknown as readonly Child[],
    } as unknown as Child;
    const panelBody = {
      tag: "div",
      key: "panel",
      attrs: { "data-slot": "panel-content" },
      children: [],
    } as unknown as Child;
    return [portalled(part("root", [contentSlot, panelBody], {
      style: "position: absolute; margin: 0;",
    }))];
  },
  extraOptions: {},
  properties: ["container"],
});

const popoverOverlay = overlayController(
  (api: { open(): void; close(): void }, open) => {
    if (open) api.open();
    else api.close();
  },
  true,
);
popoverOverlay.install(UiPopoverElement);

export const UiPopoverTriggerElement = defineOverlayTriggerElement({
  tag: "bevelo-popover-trigger",
  targetSelector: "bevelo-popover",
  toggle: true,
  anchorSelf: true,
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-popover": InstanceType<typeof UiPopoverElement> & OverlayControllerProperties & PortalContainerProperty;
    "bevelo-popover-trigger": InstanceType<typeof UiPopoverTriggerElement>;
  }
}
