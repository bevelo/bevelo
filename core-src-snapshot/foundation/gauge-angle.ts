// A value on a radial gauge: which angle it sits at, which value an angle means,
// and which value the pointer is over. The maths behind a circular progress
// ring, a radial meter, a knob and the dial a rating's stars can be laid out on.
//
// Degrees, not radians, and the canvas convention: 0° is 3 o'clock and positive
// angles turn clockwise, which is what `Math.atan2(dy, dx)` returns in a
// y-points-down space and what an SVG arc's `large-arc-flag` maths expects. A
// host that thinks in radians converts once, at the boundary.
//
// The default start is -90° — 12 o'clock, where every gauge in every dashboard
// starts — and the default sweep is a full turn. A sweep is clamped to one turn
// in either direction because more than one turn maps a point on the ring to two
// values, which makes the inverse question ("what value is under the pointer?")
// unanswerable. A negative sweep runs counter-clockwise, which is how a right-to
// left gauge or a volume knob that turns the other way is written.
//
// The value is clamped into the range before it is mapped, like `gaugePercent`:
// an angle describes a position the gauge can draw, never a position past its
// end. A broken number (NaN, an infinite pointer coordinate) reads as the
// minimum instead of propagating NaN into a transform.
//
// The inverse clamps to the *nearest end* of the sweep rather than wrapping
// around the ring. A pointer 10° before a half gauge's start is nearer its start
// than its end, so it maps to the minimum; wrapping would map it to the maximum,
// which is the bug that makes a knob jump when the pointer leaves its arc.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Point } from "./direct-manipulation/geometry";
import { gaugeRegions } from "./gauge-regions";

/** How a gauge's sweep is placed. */
export interface GaugeAngleOptions {
  /** The lowest value; required, because an angle without a range has no scale. */
  readonly min: number;
  /** The highest value. */
  readonly max: number;
  /** Where the minimum sits, in degrees; 0 is 3 o'clock and angles turn
   * clockwise. @defaultValue -90 (12 o'clock) */
  readonly startAngle?: number;
  /** How far the scale turns from the start, in degrees. Negative turns
   * counter-clockwise; clamped to one turn either way.
   * @defaultValue 360 */
  readonly sweepAngle?: number;
}

/** A gauge's sweep, normalised. */
export interface GaugeAngleRange {
  readonly startAngle: number;
  /** The sweep in degrees, in [-360, 360]. Zero is a degenerate gauge whose every
   * value sits at the start. */
  readonly sweepAngle: number;
}

/** The default start: 12 o'clock. */
const DEFAULT_START_ANGLE = -90;
/** The default sweep: one full turn. */
const DEFAULT_SWEEP_ANGLE = 360;
const MAX_SWEEP = 360;

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

/** An angle folded into [0, 360). */
function normaliseAngle(angle: number): number {
  const folded = angle % 360;
  if (folded < 0) {
    return folded + 360;
  }
  // A negative multiple of a turn is -0, which is a different value to a caller
  // comparing with Object.is and no different to a rotation.
  return folded === 0 ? 0 : folded;
}

/** The shortest signed turn from `from` to `to`, in [-180, 180). */
function signedDelta(from: number, to: number): number {
  const delta = normaliseAngle(to - from);
  return delta >= 180 ? delta - 360 : delta;
}

/**
 * The sweep a gauge was asked for, normalised.
 *
 * The sweep is clamped, not wrapped: a caller that asks for 720° wants a dial of
 * some kind, not a value that maps to two angles, and the clamp is the only
 * answer that keeps `gaugeValueAtAngle` a function. The start is kept as given
 * (not folded into [0, 360)) so the angles a host reads back are the ones it
 * passed.
 */
export function gaugeAngleRange(options: GaugeAngleOptions): GaugeAngleRange {
  const startAngle = finiteOr(options.startAngle, DEFAULT_START_ANGLE);
  const requested = finiteOr(options.sweepAngle, DEFAULT_SWEEP_ANGLE);
  const sweepAngle = Math.min(MAX_SWEEP, Math.max(-MAX_SWEEP, requested));
  return { startAngle, sweepAngle };
}

/**
 * The angle a value sits at.
 *
 * The share is kept unrounded: `gaugePercent` rounds to two decimals because a
 * percentage is written into CSS as text, while an angle is multiplied and added
 * and rounds once, at the end, when a caller writes it into markup. Rounding the
 * share first would quantise the sweep to 10,000 steps and leave an arc's last
 * degree short of its end.
 */
export function gaugeAngle(value: number, options: GaugeAngleOptions): number {
  const { startAngle, sweepAngle } = gaugeAngleRange(options);
  // The range is the gauge domain's own normalisation, not a second one: a
  // broken min or max must read the same here as it does in `gaugeRegions`,
  // or a meter's bar and its dial would disagree about where the end is.
  const { min, max } = gaugeRegions(options);
  const fraction = fractionOf(value, min, max);
  const angle = startAngle + fraction * sweepAngle;
  // Written as an explicit zero so an angle at the start never reads as -0.
  return angle === 0 ? 0 : angle;
}

function fractionOf(value: number, min: number, max: number): number {
  if (!(max > min)) {
    return 0;
  }
  const clamped = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  return (clamped - min) / (max - min);
}

/**
 * The value an angle means — the inverse of `gaugeAngle`, for a pointer's
 * direction.
 *
 * An angle outside the sweep maps to the nearer end of it. A full-turn sweep has
 * no outside, so the only discontinuity is at the start, where a value just
 * before the start reads as the maximum: a full ring has to break somewhere, and
 * the start is where a host's own marks break too.
 */
export function gaugeValueAtAngle(angle: number, options: GaugeAngleOptions): number {
  const { startAngle, sweepAngle } = gaugeAngleRange(options);
  const { min, max } = gaugeRegions(options);
  if (!Number.isFinite(angle) || sweepAngle === 0) {
    return min;
  }
  const delta = signedDelta(startAngle, angle);
  let fraction: number;
  if (sweepAngle > 0) {
    const offset = delta < 0 ? delta + 360 : delta;
    if (offset <= sweepAngle) {
      fraction = offset / sweepAngle;
    } else {
      const pastEnd = offset - sweepAngle;
      const beforeStart = 360 - offset;
      fraction = pastEnd <= beforeStart ? 1 : 0;
    }
  } else {
    const offset = delta > 0 ? delta - 360 : delta;
    if (offset >= sweepAngle) {
      fraction = offset / sweepAngle;
    } else {
      const pastEnd = sweepAngle - offset;
      const beforeStart = 360 + offset;
      fraction = pastEnd <= beforeStart ? 1 : 0;
    }
  }
  return min + fraction * (max - min);
}

/**
 * The value a pointer is over.
 *
 * `point` and `centre` are in the caller's units (screen pixels, CSS pixels,
 * world units) and only their difference is used, so a keystroke-free scrub
 * needs no transform of its own. A pointer exactly at the centre has no
 * direction; the minimum is the answer a caller gets for it rather than the
 * value at 3 o'clock, which would depend on where the sweep happens to start.
 */
export function gaugeValueAtPoint(
  point: Point,
  centre: Point,
  options: GaugeAngleOptions,
): number {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !Number.isFinite(centre.x) ||
    !Number.isFinite(centre.y)
  ) {
    return gaugeRegions(options).min;
  }
  const dx = point.x - centre.x;
  const dy = point.y - centre.y;
  if (dx === 0 && dy === 0) {
    return gaugeRegions(options).min;
  }
  return gaugeValueAtAngle((Math.atan2(dy, dx) * 180) / Math.PI, options);
}

/**
 * The point on a circle at an angle — where a tick, a thumb or a label sits.
 *
 * A radius that is not a usable positive number puts the point at the centre
 * rather than at a NaN coordinate: a zero-radius gauge is a dot, not an error.
 */
export function gaugePointAtAngle(angle: number, centre: Point, radius: number): Point {
  const usableAngle = Number.isFinite(angle) ? angle : 0;
  const usableRadius = Number.isFinite(radius) && radius > 0 ? radius : 0;
  const radians = (usableAngle * Math.PI) / 180;
  return {
    x: centre.x + Math.cos(radians) * usableRadius,
    y: centre.y + Math.sin(radians) * usableRadius,
  };
}