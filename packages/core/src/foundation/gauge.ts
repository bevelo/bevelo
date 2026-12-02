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
//   gauge-angle.ts    value to angle and back, for a radial gauge
//   gauge-layout.ts   ticks, region bands and the indeterminate decision
//
// They are re-exported here so a component imports one gauge surface.
//
// @stable

import { percentOf } from "./number";

/** The normalised thresholds, the clamp and the spec's state rule live in a file
 * of their own so the layout module can read them without a cycle. The names are
 * published from here. */
export { gaugeClamp, gaugeRegions, gaugeState } from "./gauge-regions";
export type { GaugeOptions, GaugeRegions, GaugeState } from "./gauge-regions";

/** The share of the range a value covers, 0..100, rounded to two decimals.
 * A collapsed range is empty (0) rather than negative or NaN. */
export function gaugePercent(value: number, min: number, max: number): number {
  return percentOf(value, min, max);
}

/** How a gauge's value becomes text: `Intl` number options, or the host's own formatter. */
export type GaugeValueFormat = Intl.NumberFormatOptions | ((value: number) => string);

/** What a host's value-label callback is told besides the value. */
export interface GaugeValueLabelDetails {
  readonly min: number;
  readonly max: number;
  /** The value through `format` and `locale`. */
  readonly formatted: string;
  /** The value's share of the range, 0..100. */
  readonly percent: number;
}

/** The host's say over the text a gauge announces and shows for its value. */
export interface GaugeValueTextOptions {
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  /** Fixed text; wins over everything else. */
  readonly valueText?: string | undefined;
  readonly format?: GaugeValueFormat | undefined;
  readonly locale?: string | undefined;
  readonly getValueLabel?: ((value: number, details: GaugeValueLabelDetails) => string) | undefined;
}

/**
 * The value text a progress bar or meter hands its primitive, so every adapter
 * reads `format`, `locale` and `getValueLabel` the same way.
 *
 * Undefined when the host asked for nothing custom (or the bar is
 * indeterminate and has no fixed text): the primitive's own percentage answers
 * then. `locale` alone changes nothing, because the default readout is the
 * primitive's rounded percentage, not a formatted number.
 */
export function gaugeValueText(value: number | undefined, options: GaugeValueTextOptions): string | undefined {
  if (options.valueText !== undefined) return options.valueText;
  const { format, locale, getValueLabel } = options;
  if (value === undefined || (format === undefined && getValueLabel === undefined)) return undefined;
  const formatted =
    typeof format === "function" ? format(value) : new Intl.NumberFormat(locale, format).format(value);
  if (getValueLabel === undefined) return formatted;
  const min = options.min ?? 0;
  const max = options.max ?? 100;
  return getValueLabel(value, { min, max, formatted, percent: percentOf(value, min, max) });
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

// A radial gauge's angles and a scale's ticks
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
