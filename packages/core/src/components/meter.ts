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

import { defineComponent, prop } from "../component";

export type MeterState = "optimal" | "suboptimal" | "critical";

/** The normalised thresholds; also what a stylesheet may read. */
export interface MeterRegions {
  readonly min: number;
  readonly max: number;
  readonly low: number;
  readonly high: number;
  readonly optimum: number;
}

export interface MeterOptions {
  readonly min: number;
  readonly max: number;
  readonly low?: number | undefined;
  readonly high?: number | undefined;
  readonly optimum?: number | undefined;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

/** Normalises thresholds into [min, max] with low <= high. */
export function meterRegions(options: MeterOptions): MeterRegions {
  const min = finiteOr(options.min, 0);
  const max = Math.max(min, finiteOr(options.max, 100));
  const clampToRange = (value: number): number => Math.min(max, Math.max(min, value));
  const lowRaw = clampToRange(finiteOr(options.low, min));
  const highRaw = clampToRange(finiteOr(options.high, max));
  // A host that swaps low and high meant two thresholds around a middle, not a
  // broken range; ordering them keeps the regions non-empty.
  const low = Math.min(lowRaw, highRaw);
  const high = Math.max(lowRaw, highRaw);
  const optimum = clampToRange(finiteOr(options.optimum, (low + high) / 2));
  return { min, max, low, high, optimum };
}

/** Clamps a value into the meter's range. */
export function meterClamp(value: number, regions: MeterRegions): number {
  if (regions.max <= regions.min) {
    return regions.min;
  }
  return Math.min(regions.max, Math.max(regions.min, value));
}

/** The state the HTML spec assigns to a value in these regions. */
export function meterState(value: number, regions: MeterRegions): MeterState {
  const current = meterClamp(Number.isFinite(value) ? value : regions.min, regions);

  if (regions.optimum < regions.low) {
    if (current < regions.low) {
      return "optimal";
    }
    return current > regions.high ? "critical" : "suboptimal";
  }

  if (regions.optimum > regions.high) {
    if (current > regions.high) {
      return "optimal";
    }
    return current < regions.low ? "critical" : "suboptimal";
  }

  return current < regions.low || current > regions.high ? "critical" : "optimal";
}

function percentOf(value: number, regions: MeterRegions): number {
  if (regions.max <= regions.min) {
    return 0;
  }
  const ratio = (value - regions.min) / (regions.max - regions.min);
  return Math.round(Math.min(1, Math.max(0, ratio)) * 10000) / 100;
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
  },
  setup({ props }) {
    const read = () => {
      const p = props();
      const regions = meterRegions({
        min: p.min,
        max: p.max,
        low: p.low,
        high: p.high,
        optimum: p.optimum,
      });
      const value = meterClamp(p.value, regions);
      return { p, regions, value, state: meterState(value, regions) };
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
      view() {
        const { p, regions, value, state } = read();
        return {
          tag: "div",
          attrs: {
            role: "meter",
            "aria-valuemin": regions.min,
            "aria-valuemax": regions.max,
            "aria-valuenow": value,
            // Both are emitted: ARIA gives aria-valuetext precedence when it is
            // present, and a number remains available for tooling that wants it.
            "aria-valuetext": p.valueText === "" ? undefined : p.valueText,
            "aria-label": p.label === "" ? undefined : p.label,
            "data-state": state,
            "data-value": value,
            "data-percent": percentOf(value, regions),
            "data-low": regions.low,
            "data-high": regions.high,
            "data-optimum": regions.optimum,
            "data-min": regions.min,
            "data-max": regions.max,
          },
        };
      },
    };
  },
});
