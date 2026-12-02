// <bevelo-hover-card> — strict custom element: a preview card that opens after a
// hover or focus delay on its anchor and stays open while the pointer is over
// it. The card portals into the layer root; light-DOM children are its
// content. Set the `anchor` property to a function returning the anchor
// element.
//
// @stable — follows semver.

import { hoverCardPrimitive } from "@bevelo/core/primitives/hover-card";
import { hoverCapability } from "@bevelo/dom";
import { defineStrictElement, portalled } from "../strict/element";
import type { PortalContainerProperty } from "../strict/element";

export const UiHoverCardElement = defineStrictElement(hoverCardPrimitive, {
  tag: "bevelo-hover-card",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  extraOptions: {
    canHover: hoverCapability,
  },
  properties: ["container"],
  compose: ({ part, slot, instance }) => {
    const showing = (instance.get() as { showing?: boolean }).showing === true;
    return [portalled(part("root", showing ? slot : [], { style: "position: fixed; left: 0; top: 0;" }))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-hover-card": InstanceType<typeof UiHoverCardElement> & PortalContainerProperty;
  }
}
