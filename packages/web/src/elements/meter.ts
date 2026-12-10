// <bevelo-meter> — strict custom element: label and track with bar.
//
// `format`, `locale` and `getValueLabel` are properties (a formatter is a
// function, which no attribute can carry). The text they produce goes on the
// root as `aria-valuetext`, as `valueText` would.
//
// @stable — follows semver.

import { meterPrimitive } from "@bevelo/core/primitives/meter";
import { defineStrictElement } from "../strict/element";
import { resolveElementGaugeText } from "../strict/gauge";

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
  properties: ["format", "locale", "getValueLabel"],
  compose: ({ part, instance, host }) => {
    const state = instance.get() as { label?: string; min: number; max: number };
    const options = instance.options() as { value?: number; valueText?: string };
    const text = resolveElementGaugeText(options.value ?? state.min, { min: state.min, max: state.max, valueText: options.valueText }, host);
    return [
      part(
        "root",
        [part("label", [state.label ?? "Meter"]), part("track", [part("bar")])],
        { ...(text === undefined ? {} : { "aria-valuetext": text }) },
      ),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-meter": InstanceType<typeof UiMeterElement>;
  }
}
