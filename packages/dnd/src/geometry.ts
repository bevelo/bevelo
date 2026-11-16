// Geometry is the vocabulary the rest of the package shares. Everything here is
// pure and total: a drag is usually mid-flight when an element is unmounted or
// resized, so a measurement can be zero-sized, negative or NaN, and a throw
// inside a pointer handler would end the interaction. Bad input therefore
// propagates as NaN or as an empty result, never as an exception.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** A position in viewport coordinates, matching clientX/clientY. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The size of a box, independent of where it sits. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** An axis-aligned box. x/y are the top-left corner, matching DOMRect. */
export interface Rect extends Point, Size {}

/**
 * The box two rects share, or undefined when they do not overlap.
 *
 * Rects that merely touch along an edge share no area and are reported as no
 * intersection: every caller treats a zero-area collision the same as none, and
 * reporting one made neighbouring drop targets fire on a boundary pixel.
 */
export function intersection(a: Rect, b: Rect): Rect | undefined {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  // A positive test rather than "if (!right) return undefined" so that a NaN
  // measurement also falls through to undefined instead of producing a box.
  if (!(right > left) || !(bottom > top)) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The centre of a rect, the reference point every collision strategy scores from. */
export function center(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** Shared area of two rects; 0 when they do not overlap. */
export function intersectionArea(a: Rect, b: Rect): number {
  const shared = intersection(a, b);
  return shared === undefined ? 0 : shared.width * shared.height;
}

/** Distance between the centres of two rects. */
export function distanceBetween(a: Rect, b: Rect): number {
  const first = center(a);
  const second = center(b);
  return Math.hypot(second.x - first.x, second.y - first.y);
}

/**
 * Whether a point lies inside a rect, its edges included.
 *
 * A negative width or height is normalised: DOMRect never has inverted bounds,
 * but a rect assembled by hand (a test fixture, an RTL or zoomed container) can,
 * and silently returning false there produced drags that would not start.
 */
export function rectContains(rect: Rect, point: Point): boolean {
  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

/** Moves a point to the nearest position inside the rect. */
export function clampPoint(point: Point, rect: Rect): Point {
  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);
  return {
    x: Math.min(Math.max(point.x, left), right),
    y: Math.min(Math.max(point.y, top), bottom),
  };
}

/**
 * Grows a rect by the same amount on every side; a negative amount shrinks it.
 * This is how a drop target gets a tolerance ring without its element changing.
 */
export function expandRect(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + by * 2,
    height: rect.height + by * 2,
  };
}

/** Moves a rect by a delta, keeping its size: the rect of a dragged preview. */
export function translateRect(rect: Rect, delta: Point): Rect {
  return {
    x: rect.x + delta.x,
    y: rect.y + delta.y,
    width: rect.width,
    height: rect.height,
  };
}
