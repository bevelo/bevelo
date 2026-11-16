// Gauge maths is a foundation module: a progress bar, a meter and any host
// drawing a value over a range ask the same two questions — what share of the
// range is this, and is that share good, bad or indifferent?
//
// The state rules are the HTML spec's rules for the meter element, in the
// spec's order, because a meter that coloured itself "by feel" would disagree
// with every other meter on the platform. The defaults the spec does not
// require are the ones a range needs: low = min, high = max and optimum in the
// middle of them, which makes a plain meter optimal everywhere until a host
// supplies thresholds.
//
// Time is an input, never read: an indeterminate bar's phase is a function of
// the clock the caller passes, so its motion is testable frame by frame.
//
// @stable — shipped: a component relies on this module, so its names follow semver.

import { percentOf } from "./number";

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

/** The share of the range a value covers, 0..100, rounded to two decimals.
 * A collapsed range is empty (0) rather than negative or NaN. */
export function gaugePercent(value: number, min: number, max: number): number {
  return percentOf(value, min, max);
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

/**
 * Where an indeterminate bar's running highlight sits in its repeating cycle,
 * as a percentage in [0, 100).
 *
 * The phase is a pure function of the time the caller passes, so a test can fix
 * it and a host can drive it from its own clock or from a CSS animation with
 * the same number. A non-finite or non-positive duration has no cycle to be
 * partway through and reports 0 instead of NaN.
 */
export function indeterminateValue(nowMs: number, durationMs: number): number {
  if (!Number.isFinite(nowMs) || !Number.isFinite(durationMs) || durationMs <= 0) {
    return 0;
  }
  const phase = ((nowMs % durationMs) + durationMs) % durationMs;
  return (phase / durationMs) * 100;
}
