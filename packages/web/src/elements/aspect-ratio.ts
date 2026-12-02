// <bevelo-aspect-ratio> — strict custom element: the primitive owns the ratio box;
// light-DOM children fill it.
//
// @stable — follows semver.

import { aspectRatioPrimitive } from "@bevelo/core/primitives/aspect-ratio";
import { defineStrictElement } from "../strict/element";

export const UiAspectRatioElement = defineStrictElement(aspectRatioPrimitive, {
  tag: "bevelo-aspect-ratio",
  events: {},
  compose: ({ part, slot }) => [part("root", [part("content", slot)])],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-aspect-ratio": InstanceType<typeof UiAspectRatioElement>;
  }
}
