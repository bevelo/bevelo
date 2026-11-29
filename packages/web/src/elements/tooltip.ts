// <ui-tooltip> — strict custom element: anchored panel, hover capability,
// content slot keeps state across open/close.
//
// @experimental — the distribution's shape may change in any minor release.

import { tooltipPrimitive } from "@ui-kit/core/primitives/tooltip";
import { hoverCapability } from "@ui-kit/dom";
import type { Child } from "@ui-kit/core";
import { defineStrictElement } from "../strict/element";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

export const UiTooltipElement = defineStrictElement(tooltipPrimitive, {
  tag: "ui-tooltip",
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
    onOpenChange: "ui-open-change",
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
