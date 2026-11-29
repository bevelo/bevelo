// Where a dragged thing lands. A drag is a start, a pointer delta and a set of
// rules — one axis only, inside a box, on a grid, along an aspect ratio — and the
// rules are the part worth testing. The reference kit computes them inside a
// pointer session that also captures the pointer, previews the drag and
// announces the result; three DOM concerns around the arithmetic is why none of
// those rules can be tested without a browser.
//
// The result is a position, not a delta, so the same call answers "where is it
// now" during a drag and "where would it land" on hover or from a keyboard nudge.
//
// The constraints are applied in the order a user experiences them: the aspect
// projection or the axis lock (the two are mutually exclusive — a rail has one
// direction and a ratio asks for another, so the momentary Shift wins and the
// ratio is dropped rather than projected and cut), then the start plus the delta,
// then the grid, then the bounds. Snapping before clamping is deliberate — a
// position clamped first and snapped afterwards can land outside the box by half
// a grid.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { isFinitePoint, isFiniteRect, snapTo } from "./geometry";
import type { Point, Rect } from "./geometry";

/** The one axis a drag is allowed to move along. */
export type DragAxis = "x" | "y";

/** The rules a drag obeys. Every one of them is optional; none is applied by default. */
export interface DragConstraints {
  /** Locks the movement to one axis — the Shift-drag that keeps a slider on its rail. */
  readonly axis?: DragAxis;
  /**
   * The box the point may occupy. This is the allowed *positions*, not the
   * container: a caller with an element of a known size passes
   * `insetRect(container, size)` (geometry.ts), because a point function cannot
   * know what to inset by, and guessing from a rect would be wrong the first time
   * an element is rotated.
   */
  readonly bounds?: Rect;
  /** Snaps the resulting position to multiples of this, in the caller's units. 0 or a broken value means no grid. */
  readonly grid?: number;
  /**
   * Locks the movement to the direction whose width over height is this ratio —
   * drawing a shape at 16/9, dragging an element along its own diagonal. 0 keeps
   * the movement vertical (a zero-width slope), a negative or broken ratio is
   * ignored.
   */
  readonly aspect?: number;
}

/**
 * The constrained delta of a drag, before it is added to a start.
 *
 * Kept separate because a caller that applies a delta to several elements (a
 * multi-selection) needs the same constrained delta for each of them, and a
 * caller that only wants the delta of a rubber band should not have to invent a
 * start point.
 */
export function dragDelta(delta: Point, constraints: DragConstraints = {}): Point {
  if (!isFinitePoint(delta)) {
    return { x: 0, y: 0 };
  }
  let { x, y } = delta;
  const axis = constraints.axis;
  const aspect = constraints.aspect;
  // An axis lock and an aspect ratio cannot both be honoured: a rail has one
  // direction and the ratio asks for another. The rail wins, because it is the
  // momentary, deliberate choice (Shift) while the ratio is the default the user
  // is overriding — and the projection is skipped rather than applied and then
  // cut, since cutting it would still move the element along the rail by the
  // part the ratio invented.
  if (axis === undefined) {
    if (aspect !== undefined && Number.isFinite(aspect) && aspect >= 0) {
      // Project the pointer's delta onto the line through the origin with slope
      // (aspect, 1). Rejected alternative: using dx alone and deriving dy, which
      // makes a vertical drag do nothing at all, and a horizontal drag move the
      // element the wrong distance.
      const t = (x * aspect + y) / (aspect * aspect + 1);
      x = t * aspect;
      y = t;
    }
  } else if (axis === "x") {
    y = 0;
  } else {
    x = 0;
  }
  return { x, y };
}

/**
 * Where a drag that started at `start` and travelled `delta` puts the point.
 *
 * A broken start or delta answers the start unchanged: a pointer event with no
 * coordinates must leave the element where it is, not at NaN.
 */
export function dragPoint(start: Point, delta: Point, constraints: DragConstraints = {}): Point {
  if (!isFinitePoint(start) || !isFinitePoint(delta)) {
    return start;
  }
  const moved = dragDelta(delta, constraints);
  let x = start.x + moved.x;
  let y = start.y + moved.y;
  const grid = constraints.grid;
  if (grid !== undefined) {
    x = snapTo(x, grid);
    y = snapTo(y, grid);
  }
  const bounds = constraints.bounds;
  if (bounds !== undefined && isFiniteRect(bounds)) {
    // A range with no room (an element larger than its container) still pins the
    // point to the range's origin rather than letting it drift.
    x = Math.min(bounds.x + bounds.width, Math.max(bounds.x, x));
    y = Math.min(bounds.y + bounds.height, Math.max(bounds.y, y));
  }
  return { x, y };
}
