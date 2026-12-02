// <bevelo-sidebar> — strict custom element: a collapsible navigation region on
// one side. Light-DOM children are the navigation content.
//
// @stable — follows semver.

import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
import { defineStrictElement } from "../strict/element";

export const UiSidebarElement = defineStrictElement(sidebarPrimitive, {
  tag: "bevelo-sidebar",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, slot }) => [
    part("root", [part("nav", [{ tag: "div", key: "slot", attrs: { "data-slot": "content" }, children: slot as never }])]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-sidebar": InstanceType<typeof UiSidebarElement>;
  }
}
