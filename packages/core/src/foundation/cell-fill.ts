// The fill-by-area geometry: which way a fill goes, and which cells it adds.
// A source rectangle has four sides to extend from. The pointer's cell says
// how far it sits outside the rectangle on each axis; the axis with the larger
// distance wins, and a tie keeps the axis the gesture was already on. The
// result is always one rectangle: the source plus whole rows above or below, or
// whole columns left or right.
//
// Pure: cells in, bounds out. The gesture, hit testing and the host's values
// live in interactions/cell-fill.
//
// Internal module: not a public subpath.

import type { CellAddress, CellBounds } from "./cells";

/** The axis a fill extends along. */
export type CellFillAxis = "vertical" | "horizontal";

/** The side of the source a fill extends to. */
export type CellFillDirection = "up" | "down" | "left" | "right";

/** What the pointer's cell implies for one fill. */
export interface CellFillReach {
  /** The axis the gesture is on after this cell; a tie keeps the axis it was on. */
  readonly axis: CellFillAxis;
  /** The side filled, or undefined while the pointer is inside the source. */
  readonly direction: CellFillDirection | undefined;
  /** The new cells only, or undefined when nothing is added. */
  readonly fillBounds: CellBounds | undefined;
  /** The source plus the new cells. Equal to the source when nothing is added. */
  readonly resultBounds: CellBounds;
}

/**
 * How a fill from `source` towards `hit` reaches. `hit` must already be inside
 * the grid. `axis` is the axis the gesture is currently on; it wins a tie.
 */
export function reachCellFill(source: CellBounds, hit: CellAddress, axis: CellFillAxis): CellFillReach {
  const above = source.top - hit.row;
  const below = hit.row - source.bottom;
  const left = source.left - hit.column;
  const right = hit.column - source.right;
  const vertical = Math.max(above, below, 0);
  const horizontal = Math.max(left, right, 0);
  if (vertical === 0 && horizontal === 0) {
    return { axis, direction: undefined, fillBounds: undefined, resultBounds: source };
  }

  const next: CellFillAxis = vertical === horizontal ? axis : vertical > horizontal ? "vertical" : "horizontal";
  const fill = next === "vertical"
    ? below > 0
      ? { direction: "down" as const, fillBounds: { top: source.bottom + 1, bottom: hit.row, left: source.left, right: source.right } }
      : { direction: "up" as const, fillBounds: { top: hit.row, bottom: source.top - 1, left: source.left, right: source.right } }
    : right > 0
      ? { direction: "right" as const, fillBounds: { top: source.top, bottom: source.bottom, left: source.right + 1, right: hit.column } }
      : { direction: "left" as const, fillBounds: { top: source.top, bottom: source.bottom, left: hit.column, right: source.left - 1 } };

  return {
    axis: next,
    direction: fill.direction,
    fillBounds: fill.fillBounds,
    resultBounds: {
      top: Math.min(source.top, fill.fillBounds.top),
      bottom: Math.max(source.bottom, fill.fillBounds.bottom),
      left: Math.min(source.left, fill.fillBounds.left),
      right: Math.max(source.right, fill.fillBounds.right),
    },
  };
}
