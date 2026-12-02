// <bevelo-progress> — strict custom element: label, track with bar, and value
// parts composed in light DOM.
//
// `format`, `locale` and `getValueLabel` are properties (a formatter is a
// function, which no attribute can carry). The text they produce goes on the
// root as `aria-valuetext` and into the readout, as `valueText` would.
//
// @stable — follows semver.

import { gaugeValueText } from "@bevelo/core/foundation/gauge";
import type { GaugeValueTextOptions } from "@bevelo/core/foundation/gauge";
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
  properties: ["format", "locale", "getValueLabel"],
  compose: ({ part, instance, host }) => {
    const state = instance.get() as { label?: string; shown?: string; min: number; max: number };
    const options = instance.options() as { value?: number; valueText?: string };
    const custom = host as (HTMLElement & GaugeValueTextOptions) | undefined;
    const text = gaugeValueText(options.value, {
      min: state.min,
      max: state.max,
      valueText: options.valueText === "" ? undefined : options.valueText,
      format: custom?.format,
      locale: custom?.locale,
      getValueLabel: custom?.getValueLabel,
    });
    return [
      part(
        "root",
        [
          part("label", [state.label ?? "Progress"]),
          part("track", [part("bar")]),
          part("value", [text ?? state.shown ?? ""]),
        ],
        text === undefined ? {} : { "aria-valuetext": text },
      ),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-progress": InstanceType<typeof UiProgressElement>;
  }
}
