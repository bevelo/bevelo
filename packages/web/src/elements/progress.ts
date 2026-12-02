// <bevelo-progress> — strict custom element: label, track with bar, and value
// parts composed in light DOM.
//
// @experimental — the distribution's shape may change in any minor release.

import { progressPrimitive } from "@bevelo/core/primitives/progress";
import { defineStrictElement } from "../strict/element";

export const UiProgressElement = defineStrictElement(progressPrimitive, {
  tag: "bevelo-progress",
  bindings: {
    value: "number",
    min: "number",
    max: "number",
    label: "text",
    valueText: "text",
    showValue: "boolean",
    showLabel: "boolean",
  },
  events: {},
  compose: ({ part, instance }) => {
    const state = instance.get() as { label?: string; shown?: string };
    return [
      part("root", [
        part("label", [state.label ?? "Progress"]),
        part("track", [part("bar")]),
        part("value", [state.shown ?? ""]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-progress": InstanceType<typeof UiProgressElement>;
  }
}
