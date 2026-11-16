// What a gauge draws: the ticks along its scale, the bands its thresholds cut
// the ring into, and whether it has a value at all.
//
// The bands are the meter spec's regions made visible. Their states are not
// re-derived here: each band asks `gaugeState` at a value inside it, and the
// answer is constant across the band by the spec's own definition (the state
// changes only at `low`, `high` and `optimum`, and `optimum` only moves which
// region is optimal). Re-deriving the colours in a layout module is exactly how a
// meter's bar and its dial end up disagreeing.
//
// A band with no width — a plain meter whose low is its min — draws nothing, so it
// is not returned. The value exactly on a zero-width band still has a state; a
// host that wants it visible draws a tick or a mark, which is the layout's job
// and not the band's.
//
// Tick counts are capped. The cap is a guard, not a design limit: a host that
// computes `count` from a data series can produce a number in the millions, and a
// million objects is a worse answer than a dense scale.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { GaugeAngleOptions } from "./gauge-angle";
import { gaugeAngleRange } from "./gauge-angle";
import type { GaugeOptions, GaugeState } from "./gauge-regions";
import { gaugeRegions, gaugeState } from "./gauge-regions";

/** The most ticks a scale will lay out; more is a dot, not a scale. */
export const MAX_GAUGE_TICKS = 512;

/** Where a scale's ticks go. */
export interface GaugeTickOptions extends GaugeAngleOptions {
  /** How many ticks, including both ends. Below 2 there is no scale, and 0 is
   * the answer. */
  readonly count: number;
  /** Every nth tick is a major one; the ends are always major.
   * @defaultValue 1 */
  readonly majorEvery?: number;
}

/** One tick of a scale. */
export interface GaugeTick {
  /** Position in the list, from the start of the sweep. */
  readonly index: number;
  /** How far along the sweep it sits, 0 at the minimum and 1 at the maximum. */
  readonly fraction: number;
  /** The value it marks, exact rather than rounded: a caller that wants labels
   * formats them with the same formatter the value uses. */
  readonly value: number;
  /** Where to draw it, in degrees from the gauge's start. */
  readonly angle: number;
  /** Whether it is an end or falls on the major-every mark. */
  readonly major: boolean;
}

/** A band of the scale between two thresholds. */
export interface GaugeRegionArc {
  readonly region: "low" | "middle" | "high";
  /** Where the band starts, in the gauge's values. */
  readonly fromValue: number;
  /** Where it ends. */
  readonly toValue: number;
  /** Its start along the sweep, 0 at the minimum and 1 at the maximum. */
  readonly fromFraction: number;
  readonly toFraction: number;
  /** The angles to draw its arc between, from the gauge's start. */
  readonly startAngle: number;
  readonly endAngle: number;
  /** The state a value in this band has, from the meter spec. */
  readonly state: GaugeState;
}

/** The thresholds a band layout reads. */
export interface GaugeRegionOptions extends GaugeAngleOptions, GaugeOptions {}

function angleAt(fraction: number, startAngle: number, sweepAngle: number): number {
  const angle = startAngle + fraction * sweepAngle;
  return angle === 0 ? 0 : angle;
}

function majorStep(majorEvery: number | undefined): number {
  if (majorEvery === undefined || !Number.isFinite(majorEvery) || majorEvery < 1) {
    return 1;
  }
  return Math.floor(majorEvery);
}

/**
 * A scale's ticks, from the minimum to the maximum inclusive.
 *
 * The ends are always major, whatever `majorEvery` says: a scale whose last mark
 * is a minor one loses the edge it is read against.
 */
export function gaugeTicks(options: GaugeTickOptions): readonly GaugeTick[] {
  const requested = Number.isFinite(options.count) ? Math.floor(options.count) : 0;
  if (requested < 2) {
    return [];
  }
  const total = Math.min(requested, MAX_GAUGE_TICKS);
  const { min, max } = gaugeRegions(options);
  const { startAngle, sweepAngle } = gaugeAngleRange(options);
  const step = majorStep(options.majorEvery);
  const span = max - min;
  const ticks: GaugeTick[] = [];
  for (let index = 0; index < total; index += 1) {
    const fraction = index / (total - 1);
    ticks.push({
      index,
      fraction,
      value: min + fraction * span,
      angle: angleAt(fraction, startAngle, sweepAngle),
      major: index === 0 || index === total - 1 || index % step === 0,
    });
  }
  return ticks;
}

/**
 * The bands a meter's thresholds cut the scale into, in value order.
 *
 * A band with no width is left out: a plain meter has one band, not three, and a
 * host that draws what it is given therefore draws no zero-length arc.
 */
export function gaugeRegionArcs(options: GaugeRegionOptions): readonly GaugeRegionArc[] {
  const regions = gaugeRegions(options);
  const span = regions.max - regions.min;
  if (!(span > 0)) {
    // Every band is collapsed when the range is: there is nothing to draw, and
    // the fraction below would be a division by zero.
    return [];
  }
  const { startAngle, sweepAngle } = gaugeAngleRange(options);
  const fractionOf = (value: number): number =>
    Math.min(1, Math.max(0, (value - regions.min) / span));
  const bands: readonly { region: GaugeRegionArc["region"]; from: number; to: number }[] = [
    { region: "low", from: regions.min, to: regions.low },
    { region: "middle", from: regions.low, to: regions.high },
    { region: "high", from: regions.high, to: regions.max },
  ];
  const arcs: GaugeRegionArc[] = [];
  for (const band of bands) {
    if (!(band.to > band.from)) {
      continue;
    }
    const fromFraction = fractionOf(band.from);
    const toFraction = fractionOf(band.to);
    // The band's state is constant between its own edges, so its middle is the
    // spec's answer for the whole band.
    const state = gaugeState({ ...regions, value: band.from + (band.to - band.from) / 2 });
    arcs.push({
      region: band.region,
      fromValue: band.from,
      toValue: band.to,
      fromFraction,
      toFraction,
      startAngle: angleAt(fromFraction, startAngle, sweepAngle),
      endAngle: angleAt(toFraction, startAngle, sweepAngle),
      state,
    });
  }
  return arcs;
}

/**
 * Whether a gauge has no value to show.
 *
 * `null` and `undefined` are the host saying "not known yet", which is the
 * progress bar's indeterminate case; a non-finite number is a broken reading and
 * reads the same way rather than as zero. Zero is a value and is not
 * indeterminate — a bar at zero percent is information, and treating it as
 * "unknown" is how a stalled upload looks like a starting one.
 */
export function gaugeIndeterminate(value: number | null | undefined): boolean {
  return value === null || value === undefined || !Number.isFinite(value);
}