// <bevelo-badge> — strict custom element: the primitive owns the variant and the
// dot; light-DOM children replace the label text.
//
// @stable — follows semver.

import { badgePrimitive } from "@bevelo/core/primitives/badge";
import { defineStrictElement } from "../strict/element";

export const UiBadgeElement = defineStrictElement(badgePrimitive, {
  tag: "bevelo-badge",
  events: {},
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    return [part("root", [part("dot"), ...(slot.length > 0 ? slot : [label])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-badge": InstanceType<typeof UiBadgeElement>;
  }
}
