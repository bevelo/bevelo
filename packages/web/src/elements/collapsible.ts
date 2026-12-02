// <bevelo-collapsible> — strict custom element: a disclosure button labelled by
// `label` and a panel holding the light-DOM children.
//
// @experimental — the distribution's shape may change in any minor release.

import { collapsiblePrimitive } from "@bevelo/core/primitives/collapsible";
import { defineStrictElement } from "../strict/element";

export const UiCollapsibleElement = defineStrictElement(collapsiblePrimitive, {
  tag: "bevelo-collapsible",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    return [part("root", [part("trigger", [label]), part("panel", slot)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-collapsible": InstanceType<typeof UiCollapsibleElement>;
  }
}
