// The CSS a plan entry becomes.
//
// A sortable host does not animate anything itself: it asks the engine where a row
// should sit (a PlanEntry, in this package's shape) and writes that offset into the
// row's inline transform. The reference library shipped the same idea as
// CSS.Transform.toString over its {x, y, scaleX, scaleY}; transformCss is that string,
// computed from this engine's offset, so a host's inline style keeps working when the
// import changes and nothing else does.
//
// Pure: no DOM, no measurement, no state. The numbers are the engine's, unrounded.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point } from "./geometry";

/**
 * A transform in the shape the reference library's hooks returned, and the shape this
 * engine's plan entries carry (x/y, plus an optional scale).
 *
 * The scale is optional because most plans never name one: a reorder moves rows, it does
 * not resize them, and a transform with no scale is the shorter string the reference wrote
 * for exactly that case.
 */
export interface CssTransform extends Point {
  readonly scaleX?: number;
  readonly scaleY?: number;
}

/**
 * The CSS transform to write for one offset, as the reference's CSS.Transform.toString
 * wrote it.
 *
 * Translation first, then scale when either scale is named: an omitted scale means 1, so
 * a transform that names only scaleX still carries both (a host that wrote the reference's
 * helper into style.transform gets the same string). A null or undefined transform has no
 * string, which is what an absent inline transform is.
 *
 * Numbers are not rounded. A plan's offsets are fractional whenever the measured slots
 * are, and rounding them here would be a second decision about where a row sits.
 */
export function transformCss(transform: CssTransform | null | undefined): string | undefined {
  if (transform === null || transform === undefined) return undefined;
  const translate =
    "translate3d(" + transform.x + "px, " + transform.y + "px, 0)";
  if (transform.scaleX === undefined && transform.scaleY === undefined) return translate;
  return (
    translate +
    " scaleX(" +
    (transform.scaleX ?? 1) +
    ") scaleY(" +
    (transform.scaleY ?? 1) +
    ")"
  );
}
