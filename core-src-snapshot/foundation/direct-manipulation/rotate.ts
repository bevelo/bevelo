// Turning a thing around a pivot: the rotate grip of a crop box, a dial, a
// compass, a photo being straightened. The reference kit has no rotate maths of
// its own — its resize primitive turns nothing — so the behaviour here comes from
// what the gesture has to answer, not from a port: an angle from two points, the
// shortest way there, the snap a user sees, and the Shift that constrains it.
//
// Angles are degrees, 0 points right (east), and they grow clockwise because the
// screen's y axis points down: a handle dragged from the top of a box towards its
// right is a positive rotation, which is also what CSS rotate() reports. Radians
// counter-clockwise — the maths convention — would have to be flipped here and
// again in the component, and the two flips are where sign bugs live.
//
// The value returned for an absolute rotation is deliberately *not* wrapped into
// [0, 360): a caller storing 350 and then 370 lets an animation take the short way
// round, while a wrapped 10 would spin the element backwards through the whole
// turn. Snapping still works in orientation space, so a 7° grid means the same
// thing at 370° as at 10°.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { isFinitePoint } from "./geometry";
import type { Point } from "./geometry";

/** One full turn, in degrees. */
export const FULL_TURN = 360;

/** The step Shift constrains a rotation to: the 15° stops a straighten gesture snaps to. */
export const CONSTRAIN_STEP = 15;

/** Degrees per radian, spelled once. */
const DEGREES = Math.PI / 180;

/** -0 and 0 are the same angle; keeping one spelling stops a test comparing signs. */
function normalised(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * An angle in [0, 360). A broken angle is 0 — a NaN rotation would make the
 * element vanish, and "no rotation" is the only value a caller can recover from.
 */
export function normaliseAngle(angle: number): number {
  if (!Number.isFinite(angle)) {
    return 0;
  }
  const wrapped = angle % FULL_TURN;
  return normalised(wrapped < 0 ? wrapped + FULL_TURN : wrapped);
}

/**
 * The angle from a pivot to a point, in [0, 360) and clockwise on screen.
 *
 * A point exactly on the pivot reports 0: there is no direction to report, and
 * every rotation of a zero-length arm lands on the same place, so 0 is the answer
 * that changes nothing.
 */
export function angleOf(pivot: Point, point: Point): number {
  if (!isFinitePoint(pivot) || !isFinitePoint(point)) {
    return Number.NaN;
  }
  return normaliseAngle(Math.atan2(point.y - pivot.y, point.x - pivot.x) / DEGREES);
}

/**
 * The turn from one angle to another, taking the short way round and ending in
 * (-180, 180].
 *
 * A gesture that reports the long way would spin the element a full turn when the
 * pointer crosses the -180 seam; the short way is what a hand expects. The
 * half-turn boundary is positive so that the answer is deterministic, which is
 * what a test needs to be able to pin it.
 */
export function shortestDelta(from: number, to: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return 0;
  }
  let delta = normaliseAngle(to) - normaliseAngle(from);
  if (delta > FULL_TURN / 2) {
    delta -= FULL_TURN;
  } else if (delta <= -FULL_TURN / 2) {
    delta += FULL_TURN;
  }
  return normalised(delta);
}

/**
 * The nearest multiple of a step in orientation space, in [0, 360).
 *
 * A step of 0, a negative one or a broken one means no snap: the angle comes back
 * as it went in. Snapping before normalising would let 359.9 snap to 360, which
 * nothing that reads an angle expects.
 */
export function snapAngle(angle: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) {
    return normaliseAngle(angle);
  }
  const wrapped = normaliseAngle(angle);
  return normaliseAngle(Math.round(wrapped / step) * step);
}

/** How a rotate gesture is read. */
export interface RotationOptions {
  /** The rotation the element had when the gesture began; defaults to 0. */
  readonly start?: number;
  /** Always snap to this many degrees, like a host's own 5° grid. */
  readonly snap?: number;
  /** Whether Shift is held: constrain to {@link CONSTRAIN_STEP}, or to {@link RotationOptions.constrainStep}. */
  readonly constrain?: boolean;
  /** The constrained step; defaults to {@link CONSTRAIN_STEP}. */
  readonly constrainStep?: number;
}

/**
 * The absolute rotation a gesture produces, measured from the pivot and applied
 * to the rotation the element started with.
 *
 * The delta is taken from the two angles, so a pointer that starts at 170° and
 * moves to 10° turns the element 20° rather than 200° — the "shortest way"
 * decision above, made once here instead of in every component. The result stays
 * on the same turn as `start`, so a caller can hand it straight to a transform or
 * an animation.
 *
 * Shift wins over the host's snap when both are given: it is the momentary,
 * deliberate choice, while the snap is the default the user is overriding.
 *
 * A broken pivot or point answers the start rotation, and a broken start answers
 * 0 — no gesture, no change. A NaN rotation would be written straight into a
 * transform, and 0 is the only value a caller can recover from.
 */
export function rotationFor(
  pivot: Point,
  from: Point,
  to: Point,
  options: RotationOptions = {},
): number {
  const start = options.start ?? 0;
  if (!Number.isFinite(start)) {
    return 0;
  }
  if (!isFinitePoint(pivot) || !isFinitePoint(from) || !isFinitePoint(to)) {
    return start;
  }
  const raw = start + shortestDelta(angleOf(pivot, from), angleOf(pivot, to));
  const step =
    options.constrain === true ? (options.constrainStep ?? CONSTRAIN_STEP) : options.snap;
  if (step === undefined) {
    return normalised(raw);
  }
  const snapped = snapAngle(raw, step);
  // The snapped angle is in orientation space; move it back onto the turn the
  // gesture is on so the element does not jump a whole turn when it snaps.
  return normalised(raw + shortestDelta(normaliseAngle(raw), snapped));
}

/**
 * A point turned around a pivot — where a grip sits after its box rotates, or
 * where the crop's corner lands. Same convention as everything above: degrees,
 * clockwise, y down.
 */
export function rotateAround(point: Point, pivot: Point, degrees: number): Point {
  if (!isFinitePoint(point) || !isFinitePoint(pivot) || !Number.isFinite(degrees)) {
    return point;
  }
  const radians = degrees * DEGREES;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: normalised(pivot.x + dx * cos - dy * sin),
    y: normalised(pivot.y + dx * sin + dy * cos),
  };
}
