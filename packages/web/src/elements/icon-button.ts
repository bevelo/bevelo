// <ui-icon-button> — strict custom element: an icon-only button whose label is
// its accessible name. Light-DOM children are the icon.
//
// @experimental — the distribution's shape may change in any minor release.

import { iconButtonPrimitive } from "@bevelo/core/primitives/icon-button";
import { defineStrictElement } from "../strict/element";
import type { StrictElementClass } from "../strict/element";

export const UiIconButtonElement: StrictElementClass<typeof iconButtonPrimitive, { onClick: "ui-click" }> = defineStrictElement(iconButtonPrimitive, {
  tag: "ui-icon-button",
  events: {
    onClick: "ui-click",
  },
  compose: ({ part, slot }) => [part("root", [part("host", [part("button", [part("content", slot)])])])],
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-icon-button": InstanceType<typeof UiIconButtonElement>;
  }
}
