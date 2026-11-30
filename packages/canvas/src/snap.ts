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

/** What snapping considers beyond the targets' edges and centres. */
export interface SnapOptions {
  /** A grid spacing in world units: the box's left and top edges also snap to multiples of it. */
  readonly grid?: number | undefined;
  /** Snap a box between two neighbours so the gaps on both sides are equal. */
  readonly spacing?: boolean | undefined;
}

interface Candidate {
  readonly shift: number;
  readonly guides: (moved: Rect) => SnapGuide[];
}

function across(axis: "x" | "y"): "x" | "y" {
  return axis === "x" ? "y" : "x";
}

function start(box: Rect, axis: "x" | "y"): number {
  return axis === "x" ? box.x : box.y;
}

function size(box: Rect, axis: "x" | "y"): number {
  return axis === "x" ? box.width : box.height;
}

/** The shift that centres `moving` between its nearest neighbours on `axis`, if they leave room. */
function spacingCandidate(moving: Rect, targets: readonly Rect[], axis: "x" | "y", threshold: number): Candidate | undefined {
  const other = across(axis);
  const lo = start(moving, other);
  const hi = lo + size(moving, other);
  const overlapping = targets.filter((box) => start(box, other) < hi && start(box, other) + size(box, other) > lo);
  const centre = start(moving, axis) + size(moving, axis) / 2;
  let before: Rect | undefined;
  let after: Rect | undefined;
  for (const box of overlapping) {
    const end = start(box, axis) + size(box, axis);
    if (end <= centre && (before === undefined || end > start(before, axis) + size(before, axis))) before = box;
    if (start(box, axis) >= centre && (after === undefined || start(box, axis) < start(after, axis))) after = box;
  }
  if (before === undefined || after === undefined) return undefined;
  const left = start(before, axis) + size(before, axis);
  const right = start(after, axis);
  const room = right - left - size(moving, axis);
  if (room < 0) return undefined;
  const shift = left + room / 2 - start(moving, axis);
  if (Math.abs(shift) > threshold) return undefined;
  return {
    shift,
    guides: (moved) => {
      const at = start(moved, other) + size(moved, other) / 2;
      const near = start(moved, axis);
      const far = near + size(moved, axis);
      // Two marks across the equal gaps, perpendicular to the axis they measure.
      return [
        { axis: other, at, from: left, to: near },
        { axis: other, at, from: far, to: right },
      ];
    },
  };
}

/** The shift that puts the box's leading edge on the nearest grid line, if within the threshold. */
function gridCandidate(moving: Rect, axis: "x" | "y", grid: number, threshold: number): Candidate | undefined {
  if (!(grid > 0)) return undefined;
  const edge = start(moving, axis);
  const shift = Math.round(edge / grid) * grid - edge;
  return Math.abs(shift) <= threshold ? { shift, guides: () => [] } : undefined;
}

function best(candidates: readonly (Candidate | undefined)[]): Candidate | undefined {
  let winner: Candidate | undefined;
  for (const candidate of candidates) {
    if (candidate === undefined) continue;
    if (winner === undefined || Math.abs(candidate.shift) < Math.abs(winner.shift)) winner = candidate;
  }
  return winner;
}

/**
 * Snaps a box being moved by (`dx`, `dy`) from `origin`: its edges and centre to the nearest target
 * lines, and with `options`, to equal spacing between neighbours and to a grid. On each axis the
 * smallest correction within `threshold` wins.
 *
 * `threshold` is in world units (the screen threshold divided by the camera scale).
 */
export function snapOffset(
  origin: Rect,
  dx: number,
  dy: number,
  targets: readonly Rect[],
  threshold: number,
  options: SnapOptions = {},
): SnapResult {
  const moving = { ...origin, x: origin.x + dx, y: origin.y + dy };
  const pick = (axis: "x" | "y"): Candidate | undefined => {
    const aligned = nearest(moving, targets, axis, threshold);
    return best([
      aligned.line === undefined ? undefined : { shift: aligned.shift, guides: (moved) => [guide(axis, aligned.line!, moved, targets)] },
      options.spacing === true ? spacingCandidate(moving, targets, axis, threshold) : undefined,
      options.grid === undefined ? undefined : gridCandidate(moving, axis, options.grid, threshold),
    ]);
  };
  const x = pick("x");
  const y = pick("y");
  const moved = { ...moving, x: moving.x + (x?.shift ?? 0), y: moving.y + (y?.shift ?? 0) };
  return {
    dx: dx + (x?.shift ?? 0),
    dy: dy + (y?.shift ?? 0),
    guides: [...(x?.guides(moved) ?? []), ...(y?.guides(moved) ?? [])],
  };
}

/**
 * Snaps one edge coordinate being resized: to the nearest target edge or centre on that axis, or to
 * the grid. Returns the corrected value and the line it snapped to (no line for the grid).
 */
export function snapEdge(
  value: number,
  axis: "x" | "y",
  targets: readonly Rect[],
  threshold: number,
  options: SnapOptions = {},
): { readonly value: number; readonly line: number | undefined } {
  let bestShift: number | undefined;
  let line: number | undefined;
  for (const target of targets) {
    for (const candidate of lines(target, axis)) {
      const shift = candidate - value;
      if (Math.abs(shift) <= threshold && (bestShift === undefined || Math.abs(shift) < Math.abs(bestShift))) {
        bestShift = shift;
        line = candidate;
      }
    }
  }
  if (options.grid !== undefined && options.grid > 0) {
    const shift = Math.round(value / options.grid) * options.grid - value;
    if (Math.abs(shift) <= threshold && (bestShift === undefined || Math.abs(shift) < Math.abs(bestShift))) {
      bestShift = shift;
      line = undefined;
    }
  }
  return { value: value + (bestShift ?? 0), line };
}

/** The guide for an edge snapped to `line`, spanning the resized box and the targets on that line. */
export function edgeGuide(axis: "x" | "y", line: number, box: Rect, targets: readonly Rect[]): SnapGuide {
  return guide(axis, line, box, targets);
}
