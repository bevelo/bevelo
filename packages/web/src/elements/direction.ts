// <bevelo-direction> — strict custom element: the primitive sets the reading
// direction for the subtree; light-DOM children are the subtree.
//
// @experimental — the distribution's shape may change in any minor release.

import { directionPrimitive } from "@bevelo/core/primitives/direction";
import { defineStrictElement } from "../strict/element";

export const UiDirectionElement = defineStrictElement(directionPrimitive, {
  tag: "bevelo-direction",
  events: {},
  compose: ({ part, slot }) => [part("root", [part("content", slot)])],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-direction": InstanceType<typeof UiDirectionElement>;
  }
}
