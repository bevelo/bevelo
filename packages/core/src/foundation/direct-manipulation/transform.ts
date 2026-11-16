// A direct-manipulated element has one value, not five. Translate, scale,
// rotate and skew are how a pointer gesture is expressed, and a host that keeps
// them in separate fields has to keep their composition order consistent in
// every place that touches them — the canvas that writes CSS by hand, the hit
// test that maps a click back into the element, the undo step that stores the
// old value. One value with one order removes that class of bug.
//
// The order is translate · rotate · skewX · scale, because that is the order a
// host's own `transform: translate(...) rotate(...) skew(...) scale(...)`
// applies them; the matrix is the six numbers of CSS `matrix(a, b, c, d, e, f)`,
// so a component writes the state with no conversion of its own.
//
// Angles are degrees and grow clockwise: that is what CSS rotate() means on a
// screen whose y axis points down. Radians counter-clockwise — the maths
// convention — would need a sign flip and a conversion at every boundary, which
// is a bug farm for no gain. (Rejected alternative: exposing radians and
// converting inside, which makes every test and every host speak two languages.)
//
// scaleX and scaleY are separate, not one "scale", because composition has to be
// exact in both directions: a matrix with a non-uniform scale does not decompose
// into a single uniform scale plus shear, and a gesture that composes and
// decomposes on every frame would drift. The decomposition below (rotation ·
// shear · scale, the RQ form) is exact for every invertible matrix, which is what
// lets `composeTransforms` and `transformOf` be used inside one gesture without
// accumulating error.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Point } from "./geometry";

/** Degrees per radian, spelled once: every function here converts through it. */
const DEGREES = Math.PI / 180;

/**
 * One element's transform, in the order the parts compose:
 * `translate(x, y) rotate(rotate) skewX(skewX) scale(scaleX, scaleY)`.
 *
 * `rotate` and `skewX` are degrees. A transform is data, not a CSS string: a
 * component writes it with {@link matrixOf} (or with the same order in its own
 * style), and reads it back with {@link transformOf}.
 */
export interface Transform {
  /** Horizontal translation, in the caller's units. */
  readonly x: number;
  /** Vertical translation, in the caller's units. */
  readonly y: number;
  /** Horizontal scale; 1 is unchanged, 0 collapses the axis. */
  readonly scaleX: number;
  /** Vertical scale; 1 is unchanged, 0 collapses the axis. */
  readonly scaleY: number;
  /** Clockwise rotation in degrees. */
  readonly rotate: number;
  /** Horizontal shear in degrees; positive leans the top edge to the right. */
  readonly skewX: number;
}

/** The six values of CSS `matrix(a, b, c, d, e, f)`. */
export interface Matrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/** The transform that does nothing; the safe answer when a value is broken. */
export const IDENTITY_TRANSFORM: Transform = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotate: 0,
  skewX: 0,
};

/** The matrix that does nothing. */
export const IDENTITY_MATRIX: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/**
 * The transform about a pivot: a pinch's scale and rotation, a wheel zoom at the
 * pointer, a rotation of a selection about its centre.
 */
export interface About {
  /** Uniform scale; defaults to 1. */
  readonly scale?: number;
  /** Clockwise rotation in degrees; defaults to 0. */
  readonly rotate?: number;
}

/**
 * -0 compares and serialises differently from 0 while meaning the same angle, so
 * every decomposition result is passed through this: a test that compares values
 * should not have to know which side of zero the trigonometry landed on.
 */
function normalised(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * The matrix a transform means.
 *
 * A transform with a broken number in it becomes the identity rather than a NaN
 * matrix: a NaN in a style makes the element disappear with no clue where, while
 * the identity keeps it on screen and keeps the bug visible in the state.
 */
export function matrixOf(transform: Transform): Matrix {
  const { x, y, scaleX, scaleY, rotate, skewX } = transform;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(scaleX) ||
    !Number.isFinite(scaleY) ||
    !Number.isFinite(rotate) ||
    !Number.isFinite(skewX)
  ) {
    return IDENTITY_MATRIX;
  }
  const radians = rotate * DEGREES;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const shear = Math.tan(skewX * DEGREES);
  return {
    a: normalised(cos * scaleX),
    b: normalised(sin * scaleX),
    c: normalised((cos * shear - sin) * scaleY),
    d: normalised((sin * shear + cos) * scaleY),
    e: normalised(x),
    f: normalised(y),
  };
}

/**
 * The transform a matrix means.
 *
 * The inverse of {@link matrixOf} for every invertible matrix. Two matrices have
 * no unique decomposition: one whose x axis has collapsed to a point (a scale of
 * 0) has no observable rotation, and one whose y scale is 0 has no observable
 * shear — they are reported with rotation and shear 0, which reproduces the
 * collapsed matrix exactly. A matrix with a broken number becomes the identity
 * for the same reason a broken transform does.
 */
export function transformOf(matrix: Matrix): Transform {
  const { a, b, c, d, e, f } = matrix;
  if (
    !Number.isFinite(a) ||
    !Number.isFinite(b) ||
    !Number.isFinite(c) ||
    !Number.isFinite(d) ||
    !Number.isFinite(e) ||
    !Number.isFinite(f)
  ) {
    return IDENTITY_TRANSFORM;
  }
  const scaleX = Math.hypot(a, b);
  if (scaleX === 0) {
    // The x axis is a point: every rotation in the world maps it there, so the
    // y axis keeps only its length. Reporting a rotation would be a guess.
    return {
      x: normalised(e),
      y: normalised(f),
      scaleX: 0,
      scaleY: normalised(Math.hypot(c, d)),
      rotate: 0,
      skewX: 0,
    };
  }
  const rotate = normalised(Math.atan2(b, a) / DEGREES);
  const radians = rotate * DEGREES;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // The second column, un-rotated and divided by the y scale, is (shear, 1).
  const scaleY = normalised(-sin * c + cos * d);
  const shear = scaleY === 0 ? 0 : (cos * c + sin * d) / scaleY;
  return {
    x: normalised(e),
    y: normalised(f),
    scaleX: normalised(scaleX),
    scaleY,
    rotate,
    skewX: normalised(Math.atan(shear) / DEGREES),
  };
}

/**
 * The matrix of `after` applied on top of `before` — the multiplication a nested
 * transform needs, and the reason a pinch can be applied to an element that
 * already has a rotation without re-deriving it.
 *
 * A broken matrix makes the product the identity: a product with one NaN in it
 * loses every other value in the chain, and the identity keeps the caller's
 * element where it was.
 */
export function multiplyMatrices(after: Matrix, before: Matrix): Matrix {
  const values = [after.a, after.b, after.c, after.d, after.e, after.f, before.a, before.b, before.c, before.d, before.e, before.f];
  if (!values.every((value) => Number.isFinite(value))) {
    return IDENTITY_MATRIX;
  }
  return {
    a: normalised(after.a * before.a + after.c * before.b),
    b: normalised(after.b * before.a + after.d * before.b),
    c: normalised(after.a * before.c + after.c * before.d),
    d: normalised(after.b * before.c + after.d * before.d),
    e: normalised(after.a * before.e + after.c * before.f + after.e),
    f: normalised(after.b * before.e + after.d * before.f + after.f),
  };
}

/**
 * The transform that applies `after` on top of `before`.
 *
 * This is the "compose" half of the module: two transforms become one value a
 * host can store, and because the decomposition is exact for invertible matrices
 * the composition can be repeated every frame without drift. A composition that
 * collapses an axis (a scale of 0) keeps its collapse, since that is the mapping
 * the caller asked for.
 */
export function composeTransforms(after: Transform, before: Transform): Transform {
  return transformOf(multiplyMatrices(matrixOf(after), matrixOf(before)));
}

/**
 * Where a matrix sends a point.
 *
 * A broken matrix sends the point nowhere new: the identity is the only answer
 * that does not move a handle the caller is about to hit-test.
 */
export function applyMatrix(matrix: Matrix, point: Point): Point {
  const { a, b, c, d, e, f } = matrix;
  const values = [a, b, c, d, e, f, point.x, point.y];
  if (!values.every((value) => Number.isFinite(value))) {
    return { x: point.x, y: point.y };
  }
  return { x: normalised(a * point.x + c * point.y + e), y: normalised(b * point.x + d * point.y + f) };
}

/** Where a transform sends a point. */
export function mapPoint(transform: Transform, point: Point): Point {
  return applyMatrix(matrixOf(transform), point);
}

/**
 * The matrix that undoes another, or undefined when it cannot be undone.
 *
 * A collapsed transform (a scale of 0) has no inverse, and that is a fact a
 * caller has to handle: silently answering the identity would put every handle
 * of a collapsed element in the same place and call it a day. Undefined is the
 * honest answer, and it is the one a hit test can refuse.
 */
export function invertMatrix(matrix: Matrix): Matrix | undefined {
  const { a, b, c, d, e, f } = matrix;
  const values = [a, b, c, d, e, f];
  if (!values.every((value) => Number.isFinite(value))) {
    return undefined;
  }
  const determinant = a * d - b * c;
  // Exact zero, not "near zero": a host may legitimately scale an element to a
  // thousandth of its size, and refusing that would refuse a real gesture.
  if (determinant === 0 || !Number.isFinite(determinant)) {
    return undefined;
  }
  return {
    a: normalised(d / determinant),
    b: normalised(-b / determinant),
    c: normalised(-c / determinant),
    d: normalised(a / determinant),
    e: normalised((c * f - d * e) / determinant),
    f: normalised((b * e - a * f) / determinant),
  };
}

/**
 * A transform that scales and rotates about a pivot instead of about the origin —
 * the change a pinch makes between the two fingers, which is the only place a
 * user's gesture can sensibly turn around.
 *
 * Doing the pivot by moving the element and compensating afterwards is the
 * alternative, and it needs two extra state fields a host has to keep in sync;
 * this is one value with the pivot already in it.
 */
export function transformAbout(pivot: Point, change: About = {}): Transform {
  const scale = change.scale ?? 1;
  const rotate = change.rotate ?? 0;
  if (!Number.isFinite(pivot.x) || !Number.isFinite(pivot.y) || !Number.isFinite(scale) || !Number.isFinite(rotate)) {
    return IDENTITY_TRANSFORM;
  }
  const centred: Transform = {
    x: pivot.x,
    y: pivot.y,
    scaleX: scale,
    scaleY: scale,
    rotate,
    skewX: 0,
  };
  const back: Transform = {
    x: -pivot.x,
    y: -pivot.y,
    scaleX: 1,
    scaleY: 1,
    rotate: 0,
    skewX: 0,
  };
  return composeTransforms(centred, back);
}
