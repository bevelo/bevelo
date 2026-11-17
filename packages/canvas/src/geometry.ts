// Small box helpers the tool layer shares: normalising a drag into a box, widening a box by a
// stroke, and the "no area" answer an overlay gives when it paints nothing this frame.
//
// These are not core's geometry because each one encodes a canvas rule rather than a general
// one: `NO_AREA` is the zero-size rect the composer treats as "nothing this frame", and
// `outset` is always called with a half stroke width so the painted pixels stay inside the box.
//
// @experimental — internal to the tool layer; re-shaped as the tools need it.

import type { Point, Rect } from "@ui-kit/core";

/**
 * The overlay answer for "nothing painted this frame": a zero-size rect at the origin.
 *
 * The composer never unions a rect without positive area, so this value cannot pull a claim
 * toward the origin. It is shared and never mutated: rects are readonly throughout.
 */
export const NO_AREA: Rect = { x: 0, y: 0, width: 0, height: 0 };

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
