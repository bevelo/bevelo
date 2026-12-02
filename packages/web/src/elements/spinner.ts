// <bevelo-spinner> — strict custom element: the primitive owns the status role and
// the accessible name; the element renders the ring.
//
// @experimental — the distribution's shape may change in any minor release.

import { spinnerPrimitive } from "@bevelo/core/primitives/spinner";
import { defineStrictElement } from "../strict/element";

export const UiSpinnerElement = defineStrictElement(spinnerPrimitive, {
  tag: "bevelo-spinner",
  events: {},
  compose: ({ part }) => [part("root", [part("ring")])],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-spinner": InstanceType<typeof UiSpinnerElement>;
  }
}
