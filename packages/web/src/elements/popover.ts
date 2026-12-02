// <bevelo-popover> — strict custom element: the panel portals into the layer root,
// the anchored-panel binding owns position, presence and dismissal.
//
// @experimental — the distribution's shape may change in any minor release.

import { popoverPrimitive } from "@bevelo/core/primitives/popover";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { defineOverlayTriggerElement } from "../strict/overlay-parts";


function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiPopoverElement = defineStrictElement(popoverPrimitive, {
  tag: "bevelo-popover",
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
});

export const UiPopoverTriggerElement = defineOverlayTriggerElement({
  tag: "bevelo-popover-trigger",
  targetSelector: "bevelo-popover",
  toggle: true,
  anchorSelf: true,
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-popover": InstanceType<typeof UiPopoverElement>;
    "bevelo-popover-trigger": InstanceType<typeof UiPopoverTriggerElement>;
  }
}
