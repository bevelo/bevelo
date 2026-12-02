// <bevelo-tooltip> — strict custom element: anchored panel, hover capability,
// content slot keeps state across open/close.
//
// @experimental — the distribution's shape may change in any minor release.

import { tooltipPrimitive } from "@bevelo/core/primitives/tooltip";
import { hoverCapability } from "@bevelo/dom";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiTooltipElement = defineStrictElement(tooltipPrimitive, {
  tag: "bevelo-tooltip",
  bindings: {
    label: "text",
    open: "boolean",
    defaultOpen: "boolean",
    delayDuration: "number",
    closeDelay: "number",
    placement: "text",
    id: "text",
  },
  events: {
    onOpenChange: "bevelo-open-change",
  },
  extraOptions: {
    canHover: hoverCapability,
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    const content = part("content", [...slot]);
    const children: Child[] = label === "" ? [content] : [content, label];
    return [portalled(part("root", children, {
      style: "position: absolute; margin: 0;",
    }))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tooltip": InstanceType<typeof UiTooltipElement>;
  }
}
