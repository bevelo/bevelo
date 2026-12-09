// <bevelo-popover> — strict custom element: the panel portals into the layer root,
// the anchored-panel binding owns position, presence and dismissal.
//
// @stable — follows semver.

import { popoverPrimitive } from "@bevelo/core/primitives/popover";
import type { Child } from "@bevelo/core";
import { defineStrictElement, portalled } from "../strict/element";
import { defineOverlayTriggerElement } from "../strict/overlay-parts";
import { overlayController } from "../strict/overlay-controller";
import type { OverlayControllerProperties } from "../strict/overlay-controller";
import type { PortalContainerProperty } from "../strict/element";

export const UiPopoverElement = defineStrictElement(popoverPrimitive, {
  tag: "bevelo-popover",
  bind: (host) => popoverOverlay.bind(host),
  bindings: {
    open: "boolean",
    defaultOpen: "boolean",
    disabled: "boolean",
    modal: "text",
    placement: "text",
    offset: "number",
    label: "text",
  },
  mapOptions: (options) => ({
    ...options,
    modal: options["modal"] === "" || options["modal"] === "true" || options["modal"] === true
      ? true
      : options["modal"] === "trap-focus"
        ? "trap-focus"
        : false,
  }),
  events: {
    onOpenChange: "bevelo-open-change",
    onOpenChangeComplete: "bevelo-open-change-complete",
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
