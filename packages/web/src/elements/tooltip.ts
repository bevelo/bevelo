// <bevelo-tooltip> — strict custom element: anchored panel, hover capability,
// content slot keeps state across open/close.
//
// @stable — follows semver.

import { tooltipPrimitive } from "@bevelo/core/primitives/tooltip";
import { hoverCapability } from "@bevelo/dom";
import { defineStrictElement, portalled } from "../strict/element";
import { overlayController } from "../strict/overlay-controller";
import type { OverlayControllerProperties } from "../strict/overlay-controller";
import type { StrictTreeChild } from "../strict/element";

export const UiTooltipElement = defineStrictElement(tooltipPrimitive, {
  tag: "bevelo-tooltip",
  bind: (host) => tooltipOverlay.bind(host),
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
    const children: StrictTreeChild[] = label === "" ? [content] : [content, label];
    return [portalled(part("root", children, {
      style: "position: absolute; margin: 0;",
    }))];
  },
});

const tooltipOverlay = overlayController<{ show(): void; hide(): void }>(
  (api, open) => {
    if (open) api.show();
    else api.hide();
  },
  true,
);
tooltipOverlay.install(UiTooltipElement);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tooltip": InstanceType<typeof UiTooltipElement> & OverlayControllerProperties;
  }
}
