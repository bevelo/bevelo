// Alignment snapping: a dragged box lines up with the edges and centres of the boxes around it.
//
// Each axis is decided on its own. The moving box offers three lines per axis (left, centre, right;
// top, middle, bottom) and so does every target. The closest pair within the threshold wins, and
// the drag offset on that axis is corrected by the gap between them. A guide is drawn along the
// line the box snapped to, spanning the box and every target that shares the line.
//
// The threshold is in screen pixels, so snapping feels the same at every zoom.
//
// @experimental — first cut of snapping; may change in any minor release.

import type { Rect } from "@ui-kit/core";

/** The default snapping distance, in screen pixels. */
export const SNAP_THRESHOLD_PX = 6;

/** A guide line, in world units: vertical when `axis` is "x", horizontal when "y". */
export interface SnapGuide {
  readonly axis: "x" | "y";
  /** The line's position on its axis. */
  readonly at: number;
  /** Where the line starts and ends on the other axis. */
  readonly from: number;
  readonly to: number;
}

/** The corrected offset and the guides to draw. */
export interface SnapResult {
  readonly dx: number;
  readonly dy: number;
  readonly guides: readonly SnapGuide[];
}

function lines(box: Rect, axis: "x" | "y"): [number, number, number] {
  return axis === "x"
    ? [box.x, box.x + box.width / 2, box.x + box.width]
    : [box.y, box.y + box.height / 2, box.y + box.height];
}

/** The correction on one axis, or 0 with no line, when nothing is within `threshold`. */
function nearest(moving: Rect, targets: readonly Rect[], axis: "x" | "y", threshold: number): { shift: number; line: number | undefined } {
  let best: { shift: number; line: number } | undefined;
  const own = lines(moving, axis);
  for (const target of targets) {
    for (const line of lines(target, axis)) {
      for (const mine of own) {
        const shift = line - mine;
        if (Math.abs(shift) > threshold) continue;
        if (best === undefined || Math.abs(shift) < Math.abs(best.shift)) best = { shift, line };
      }
    }
  }
  return best === undefined ? { shift: 0, line: undefined } : best;
}

/** The guide along `line`, spanning the moved box and every target that has an edge or centre on it. */
function guide(axis: "x" | "y", line: number, moved: Rect, targets: readonly Rect[]): SnapGuide {
  const across = axis === "x" ? "y" : "x";
  const span = (box: Rect): [number, number] =>
    across === "y" ? [box.y, box.y + box.height] : [box.x, box.x + box.width];
  let [from, to] = span(moved);
  for (const target of targets) {
    if (!lines(target, axis).some((value) => Math.abs(value - line) < 1e-9)) continue;
    const [start, end] = span(target);
    from = Math.min(from, start);
    to = Math.max(to, end);
  }
  return { axis, at: line, from, to };
}

/**
 * Snaps a box being moved by (`dx`, `dy`) from `origin` to the nearest target lines.
 *
 * `threshold` is in world units (the screen threshold divided by the camera scale).
 */
export function snapOffset(origin: Rect, dx: number, dy: number, targets: readonly Rect[], threshold: number): SnapResult {
  const moving = { ...origin, x: origin.x + dx, y: origin.y + dy };
  const x = nearest(moving, targets, "x", threshold);
  const y = nearest(moving, targets, "y", threshold);
  const moved = { ...moving, x: moving.x + x.shift, y: moving.y + y.shift };
  const guides: SnapGuide[] = [];
  if (x.line !== undefined) guides.push(guide("x", x.line, moved, targets));
  if (y.line !== undefined) guides.push(guide("y", y.line, moved, targets));
  return { dx: dx + x.shift, dy: dy + y.shift, guides };
}
