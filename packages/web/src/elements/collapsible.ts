// <bevelo-collapsible> — strict custom element: a disclosure button labelled by
// `label` (or holding the `slot="trigger"` children) and a panel holding the
// other light-DOM children.
//
// @stable — follows semver.

import { collapsiblePrimitive } from "@bevelo/core/primitives/collapsible";
import { defineStrictElement } from "../strict/element";
import { extendApi } from "../strict/extend-api";

const CollapsibleElement = defineStrictElement(collapsiblePrimitive, {
  tag: "bevelo-collapsible",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, slot, slotted, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    const trigger = slotted("trigger");
    return [part("root", [part("trigger", trigger.length > 0 ? trigger : [label]), part("panel", slot)])];
  },
});

/** The element's `api`: the primitive's methods plus the controller the other adapters offer. */
export const UiCollapsibleElement = extendApi(CollapsibleElement, (api) => ({
  open: (): void => api.setOpen(true),
  close: (): void => api.setOpen(false),
  toggle: (): void => api.setOpen(!api.isOpen()),
}));

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-collapsible": InstanceType<typeof UiCollapsibleElement>;
  }
}
