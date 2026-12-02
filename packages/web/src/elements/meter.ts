// <bevelo-meter> — strict custom element: label and track with bar.
//
// @experimental — the distribution's shape may change in any minor release.

import { meterPrimitive } from "@bevelo/core/primitives/meter";
import { defineStrictElement } from "../strict/element";

export const UiMeterElement = defineStrictElement(meterPrimitive, {
  tag: "bevelo-meter",
  bindings: {
    value: "number",
    min: "number",
    max: "number",
    low: "number",
    high: "number",
    optimum: "number",
    label: "text",
    valueText: "text",
    showLabel: "boolean",
  },
  events: {},
  compose: ({ part, instance }) => {
    const state = instance.get() as { label?: string };
    return [
      part("root", [
        part("label", [state.label ?? "Meter"]),
        part("track", [part("bar")]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-meter": InstanceType<typeof UiMeterElement>;
  }
}
