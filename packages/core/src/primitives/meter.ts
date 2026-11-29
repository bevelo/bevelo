// A meter, as a primitive: a value over a range, measured against
// low/high/optimum thresholds.
//
// The state is computed from the rules the HTML spec gives for `<meter>`,
// through the same ../foundation/gauge functions components/meter.ts uses, so a
// meter rendered by a headless adapter cannot disagree with a meter rendered by
// the legacy view. The rules, in the spec's order:
//
//   1. The low region is values below low, the high region above high, and the
//      middle region is everything between.
//   2. The optimum region is the low region when optimum < low, the high region
//      when optimum > high, and otherwise the middle region. The worst region
//      is the opposite: high, low, or both low and high.
//   3. A value in the optimum region is optimal; a value in the worst region is
//      critical; anything else is suboptimal.
//
// Parts: label (optional, for the eye only), track and bar. Both paint parts are
// decorative and carry data-percent themselves, because an `attr()` stylesheet
// reads the element the attribute is written on.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { gaugeClamp, gaugePercent, gaugeRegions, gaugeState } from "../foundation/gauge";
import type { GaugeState } from "../foundation/gauge";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveMeterOptions = {
  value?: number;
  min?: number;
  max?: number;
  /** Below this is the low region; defaults to min. */
  low?: number;
  /** Above this is the high region; defaults to max. */
  high?: number;
  /** The best value; defaults to the middle of low and high. */
  optimum?: number;
  label?: string;
  /** Human-readable value; ARIA gives it precedence over the number. */
  valueText?: string;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
};

export type PrimitiveMeterState = {
  /** The value after clamping into the range. */
  value: number;
  state: GaugeState;
  percent: number;
  min: number;
  max: number;
  low: number;
  high: number;
  optimum: number;
  label: string;
  valueText: string;
  showLabel: boolean;
};

export type PrimitiveMeterApi = {
  /** The clamped value, readable at any time. */
  readonly value: number;
  readonly state: GaugeState;
};

function derive(options: PrimitiveMeterOptions): PrimitiveMeterState {
  const regions = gaugeRegions({
    min: options.min ?? 0,
    max: options.max ?? 100,
    low: options.low,
    high: options.high,
    optimum: options.optimum,
  });
  const value = gaugeClamp(options.value ?? 0, regions.min, regions.max);
  return {
    value,
    state: gaugeState({ value, ...regions }),
    percent: gaugePercent(value, regions.min, regions.max),
    min: regions.min,
    max: regions.max,
    low: regions.low,
    high: regions.high,
    optimum: regions.optimum,
    label: options.label ?? "Meter",
    valueText: options.valueText ?? "",
    showLabel: options.showLabel === true,
  };
}

export const meterPrimitive = definePrimitive<
  PrimitiveMeterOptions,
  PrimitiveMeterState,
  PrimitiveMeterApi
>({
  name: "meter",
  defaults: {
    value: 0,
    min: 0,
    max: 100,
    label: "Meter",
    valueText: "",
    showLabel: false,
  },
  options: {
    value: "number",
    min: "number",
    max: "number",
    low: "number",
    high: "number",
    optimum: "number",
    label: "string",
    valueText: "string",
    showLabel: "boolean",
  },
  state: derive,
  sync: derive,
  api: ({ get }) => ({
    get value() {
      return get().value;
    },
    get state() {
      return get().state;
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      role: "meter",
      attrs: (current) => {
        const attrs: Record<string, AttrValue> = {
          role: "meter",
          "data-slot": "meter",
          "aria-valuemin": current.min,
          "aria-valuemax": current.max,
          "aria-valuenow": current.value,
          // Both are emitted: ARIA gives aria-valuetext precedence when it is
          // present, and a number remains available for tooling that wants it.
          "aria-valuetext": current.valueText === "" ? undefined : current.valueText,
          "aria-label": current.label === "" ? undefined : current.label,
          "data-state": current.state,
          "data-value": current.value,
          "data-percent": current.percent,
          "data-low": current.low,
          "data-high": current.high,
          "data-optimum": current.optimum,
          "data-min": current.min,
          "data-max": current.max,
        };
        return attrs;
      },
    },
    label: {
      tag: "span",
      when: (current) => current.showLabel && current.label !== "",
      attrs: () => ({
        "data-part": "label",
        "data-slot": "meter-label",
        // The name is already on the root as aria-label; painting it again is
        // for the eye only, so the visible copy is kept out of the
        // accessibility tree instead of being announced twice.
        "aria-hidden": "true",
      }),
    },
    track: {
      tag: "span",
      attrs: () => ({
        "data-part": "track",
        "data-slot": "meter-track",
        "aria-hidden": "true",
      }),
    },
    bar: {
      tag: "span",
      attrs: (current) => ({
        "data-part": "bar",
        "data-slot": "meter-indicator",
        "aria-hidden": "true",
        "data-percent": current.percent,
      }),
    },
  }),
});
