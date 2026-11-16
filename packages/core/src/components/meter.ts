// A meter: a value over a range, measured against low/high/optimum thresholds.
//
// The state is computed from the rules the HTML spec gives for <meter>, because
// a meter that coloured itself "by feel" would disagree with every other meter
// on the platform. The rules, in the spec's order:
//
//   1. The low region is values below low, the high region above high, and the
//      middle region is everything between.
//   2. The optimum region is the low region when optimum < low, the high region
//      when optimum > high, and otherwise the middle region. The worst region
//      is the opposite: high, low, or both low and high.
//   3. A value in the optimum region is optimal; a value in the worst region is
//      critical; anything else is suboptimal.
//
// The defaults the spec does not require are the ones a range needs: low = min,
// high = max and optimum in the middle of them, which makes a plain meter
// optimal everywhere until a host supplies thresholds.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { gaugeClamp, gaugePercent, gaugeRegions, gaugeState } from "../foundation/gauge";
import type { GaugeOptions, GaugeRegions, GaugeState } from "../foundation/gauge";

// The gauge maths lives in the foundation (../foundation/gauge): the HTML meter
// algorithm, the percent and the clamp are shared with progress and with any
// host that reports a value over a range. The names this component already
// exported stay importable from here, with their original signatures.

export type MeterState = GaugeState;

/** The normalised thresholds; also what a stylesheet may read. */
export type MeterRegions = GaugeRegions;

export type MeterOptions = GaugeOptions;

/** Normalises thresholds into [min, max] with low <= high. */
export function meterRegions(options: MeterOptions): MeterRegions {
  return gaugeRegions(options);
}

/** Clamps a value into the meter's range. */
export function meterClamp(value: number, regions: MeterRegions): number {
  return gaugeClamp(value, regions.min, regions.max);
}

/** The state the HTML spec assigns to a value in these regions. */
export function meterState(value: number, regions: MeterRegions): MeterState {
  return gaugeState({ value, ...regions });
}

export const meter = defineComponent({
  name: "meter",
  props: {
    value: prop.number(0),
    min: prop.number(0),
    max: prop.number(100),
    /** Below this is the low region; defaults to min. */
    low: prop.data<number>(),
    /** Above this is the high region; defaults to max. */
    high: prop.data<number>(),
    /** The best value; defaults to the middle of low and high. */
    optimum: prop.data<number>(),
    label: prop.text("Meter"),
    /** Human-readable value; ARIA gives it precedence over the number. */
    valueText: prop.text(""),
    /** Whether the accessible name is also rendered as visible text. */
    showLabel: prop.boolean(false),
  },
  setup({ props }) {
    const read = () => {
      const p = props();
      const regions = gaugeRegions({
        min: p.min,
        max: p.max,
        low: p.low,
        high: p.high,
        optimum: p.optimum,
      });
      const value = gaugeClamp(p.value, regions.min, regions.max);
      return { p, regions, value, state: gaugeState({ value, ...regions }) };
    };

    return {
      api: {
        get value(): number {
          return read().value;
        },
        get state(): MeterState {
          return read().state;
        },
      },
      // Parts: track and bar, the same shape as a progress bar. Both are
      // decorative paint with no role of their own (aria-hidden), and the bar
      // repeats data-percent because attr() reads the element it is written on.
      // The root keeps no marker — it is the component itself.
      view() {
        const { p, regions, value, state } = read();
        const share = gaugePercent(value, regions.min, regions.max);
        return {
          tag: "div",
          attrs: {
            role: "meter",
            "data-slot": "meter",
            "aria-valuemin": regions.min,
            "aria-valuemax": regions.max,
            "aria-valuenow": value,
            // Both are emitted: ARIA gives aria-valuetext precedence when it is
            // present, and a number remains available for tooling that wants it.
            "aria-valuetext": p.valueText === "" ? undefined : p.valueText,
            "aria-label": p.label === "" ? undefined : p.label,
            "data-state": state,
            "data-value": value,
            "data-percent": share,
            "data-low": regions.low,
            "data-high": regions.high,
            "data-optimum": regions.optimum,
            "data-min": regions.min,
            "data-max": regions.max,
          },
          children: [
            ...(p.showLabel && p.label !== ""
              ? [
                  {
                    tag: "span",
                    attrs: {
                      "data-part": "label",
                      "data-slot": "meter-label",
                      "aria-hidden": "true",
                    },
                    children: [p.label],
                  },
                ]
              : []),
            {
              tag: "span",
              attrs: { "data-part": "track", "data-slot": "meter-track", "aria-hidden": "true" },
              children: [
                {
                  tag: "span",
                  attrs: {
                    "data-part": "bar",
                    "data-slot": "meter-indicator",
                    "aria-hidden": "true",
                    "data-percent": share,
                  },
                },
              ],
            },
          ],
        };
      },
    };
  },
});