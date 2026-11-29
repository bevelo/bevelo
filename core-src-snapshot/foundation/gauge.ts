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
// Three modules carry this surface, and this file is where a host reaches them:
//
//   gauge-regions.ts  the spec's state rules and the threshold normalisation
//                     (@stable — they shipped before the completion)
//   gauge-angle.ts    value to angle and back, for a radial gauge (@experimental)
//   gauge-layout.ts   ticks, region bands and the indeterminate decision
//                     (@experimental)
//
// The completion modules are re-exported here so the module a component already
// imports keeps publishing one gauge surface. Nothing in core imports them yet,
// which is why they are still @experimental.
//
// @stable — follows semver.

import { percentOf } from "./number";

/** The normalised thresholds, the clamp and the spec's state rule live in a file
 * of their own so the layout completion can read them without a cycle. The names
 * are published from here, exactly as before. */
export { gaugeClamp, gaugeRegions, gaugeState } from "./gauge-regions";
export type { GaugeOptions, GaugeRegions, GaugeState } from "./gauge-regions";

/** The share of the range a value covers, 0..100, rounded to two decimals.
 * A collapsed range is empty (0) rather than negative or NaN. */
export function gaugePercent(value: number, min: number, max: number): number {
  return percentOf(value, min, max);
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

// The completion: a radial gauge's angles and a scale's ticks, both
// @experimental until a component ships on them.
export {
  gaugeAngle,
  gaugeAngleRange,
  gaugePointAtAngle,
  gaugeValueAtAngle,
  gaugeValueAtPoint,
} from "./gauge-angle";
export type { GaugeAngleOptions, GaugeAngleRange } from "./gauge-angle";

export {
  gaugeIndeterminate,
  gaugeRegionArcs,
  gaugeTicks,
  MAX_GAUGE_TICKS,
} from "./gauge-layout";
export type {
  GaugeRegionArc,
  GaugeRegionOptions,
  GaugeTick,
  GaugeTickOptions,
} from "./gauge-layout";
