// <bevelo-label> — strict custom element: a form label with a required marker.
// Light-DOM children replace the label text.
//
// @experimental — the distribution's shape may change in any minor release.

import { labelPrimitive } from "@bevelo/core/primitives/label";
import { defineStrictElement } from "../strict/element";

export const UiLabelElement = defineStrictElement(labelPrimitive, {
  tag: "bevelo-label",
  events: {},
  compose: ({ part, slot, instance }) => {
    const state = instance.get() as { text?: string; marker?: string };
    const text = slot.length > 0 ? slot : [state.text ?? ""];
    return [part("root", [...text, part("marker", [state.marker ?? "*"])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-label": InstanceType<typeof UiLabelElement>;
  }
}
