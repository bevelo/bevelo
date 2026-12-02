// <bevelo-separator> — strict custom element: the primitive owns the role,
// orientation and name; the element owns the one node.
//
// @experimental — the distribution's shape may change in any minor release.

import { separatorPrimitive } from "@bevelo/core/primitives/separator";
import { defineStrictElement } from "../strict/element";

export const UiSeparatorElement = defineStrictElement(separatorPrimitive, {
  tag: "bevelo-separator",
  bindings: {
    orientation: "text",
    decorative: "boolean",
    label: "text",
  },
  events: {},
  compose: ({ part, slot }) => [part("root", [...slot])],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-separator": InstanceType<typeof UiSeparatorElement>;
  }
}
