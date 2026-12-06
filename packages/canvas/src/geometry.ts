// Small box helpers the tool layer shares: normalising a drag into a box, widening a box by a
// stroke, and the "no area" answer an overlay gives when it paints nothing this frame.
//
// These are not in ./surface because each one encodes a canvas rule rather than a general
// one: `NO_AREA` is the zero-size rect the composer treats as "nothing this frame", and
// `outset` is always called with a half stroke width so the painted pixels stay inside the box.
//
// @experimental — may change in any minor release.

import type { Point, Rect } from "./surface";

/**
 * The overlay answer for "nothing painted this frame": a zero-size rect at the origin.
 *
 * The composer never unions a rect without positive area, so this value cannot pull a claim
 * toward the origin. It is shared and never mutated: rects are readonly throughout.
 */
export const NO_AREA: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** A box covering every element a document can hold. */
export const WHOLE: Rect = {
  x: -Number.MAX_VALUE,
  y: -Number.MAX_VALUE,
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

/** The world window a document is read over by default. */
export const WORLD: Rect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/** Whether two boxes have bit-identical coordinates and sizes. */
export function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Non-allocating half-open intersection check matching `intersectRects(a, b) !== undefined`. */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(
    Math.min(a.x + a.width, b.x + b.width) <= Math.max(a.x, b.x) ||
    Math.min(a.y + a.height, b.y + b.height) <= Math.max(a.y, b.y)
  );
}

/** Whether `outer` contains `inner` inclusively. */
export function containsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** The union of `boxes`, or `undefined` when empty. */
export function unionBoxes(boxes: Iterable<Rect>, positiveOnly = false): Rect | undefined {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  let any = false;
  for (const box of boxes) {
    if (positiveOnly && !(box.width > 0 && box.height > 0)) continue;
    any = true;
    if (box.x < left) left = box.x;
    if (box.y < top) top = box.y;
    const r = box.x + box.width;
    const b = box.y + box.height;
    if (r > right) right = r;
    if (b > bottom) bottom = b;
  }
  if (!any || (positiveOnly && (!Number.isFinite(left) || !Number.isFinite(right)))) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The smallest box with both corners given: a drag may run in any direction. */
export function boxBetween(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/** The box grown by `amount` on every side. Used with half a stroke width, so the stroke stays inside. */
export function outset(rect: Rect, amount: number): Rect {
  return {
    x: rect.x - amount,
    y: rect.y - amount,
    width: rect.width + amount * 2,
    height: rect.height + amount * 2,
  };
}
