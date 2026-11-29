// The HTML meter rules, in the spec's order, and the normalisation of the
// thresholds they read: one home for "what state is this value in" and "what is
// the range".
//
// This block used to live inside `gauge.ts`. It moved here unchanged when the
// gauge domain grew its angle and layout completions: a layout module colours the
// low, middle and high bands, and reading the spec's state rule from `gauge.ts`
// while `gauge.ts` re-exported that module would be an import cycle. The public
// names are still published from `gauge.ts`, so nothing a host imports moved.
//
// @stable — shipped: a component relies on this module, so its names follow semver.

export type GaugeState = "optimal" | "suboptimal" | "critical";

/** The normalised thresholds; also what a stylesheet may read. */
export interface GaugeRegions {
  readonly min: number;
  readonly max: number;
  readonly low: number;
  readonly high: number;
  readonly optimum: number;
}

export interface GaugeOptions {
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
export function gaugeRegions(options: GaugeOptions): GaugeRegions {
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

/** Clamps a value into the range; a zero or negative span collapses to min. */
export function gaugeClamp(value: number, min: number, max: number): number {
  if (max <= min) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * The state the HTML spec assigns to a value in these regions.
 *
 *   1. The low region is values below low, the high region above high, and the
 *      middle region is everything between.
 *   2. The optimum region is the low region when optimum < low, the high region
 *      when optimum > high, and otherwise the middle region. The worst region
 *      is the opposite: high, low, or both low and high.
 *   3. A value in the optimum region is optimal; a value in the worst region is
 *      critical; anything else is suboptimal.
 *
 * The value is clamped into the range first, so a meter never reports a state
 * for a value it could not show. A non-finite value reads as the minimum,
 * which is the same fallback the element itself takes.
 */
export function gaugeState(input: GaugeOptions & { readonly value: number }): GaugeState {
  const regions = gaugeRegions(input);
  const current = gaugeClamp(
    Number.isFinite(input.value) ? input.value : regions.min,
    regions.min,
    regions.max,
  );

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
