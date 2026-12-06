// Alignment snapping: a dragged box lines up with the edges and centres of the boxes around it.
//
// Each axis is decided on its own. The moving box offers three lines per axis (left, centre, right;
// top, middle, bottom) and so does every target. The closest pair within the threshold wins, and
// the drag offset on that axis is corrected by the gap between them. A guide is drawn along the
// line the box snapped to, spanning the box and every target that shares the line.
//
// The threshold is in screen pixels, so snapping feels the same at every zoom.
//
// @experimental — may change in any minor release.

import type { Rect } from "./surface";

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

function guide(axis: "x" | "y", line: number, moved: Rect, targets: readonly Rect[]): SnapGuide {
  const acrossX = axis === "y";
  let from = acrossX ? moved.x : moved.y;
  let to = from + (acrossX ? moved.width : moved.height);
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    const t0 = axis === "x" ? target.x : target.y;
    const tSize = axis === "x" ? target.width : target.height;
    const t1 = t0 + tSize / 2;
    const t2 = t0 + tSize;
    if (Math.abs(t0 - line) >= 1e-9 && Math.abs(t1 - line) >= 1e-9 && Math.abs(t2 - line) >= 1e-9) continue;
    const start = acrossX ? target.x : target.y;
    const end = start + (acrossX ? target.width : target.height);
    if (start < from) from = start;
    if (end > to) to = end;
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

interface AxisWin {
  shift: number;
  kind: 0 | 1 | 2 | 3; // 0: none, 1: aligned, 2: spacing, 3: grid
  line: number;
  spaceLeft: number;
  spaceRight: number;
}

function pickAxis(
  moving: Rect,
  targets: readonly Rect[],
  axis: "x" | "y",
  threshold: number,
  options: SnapOptions,
): AxisWin {
  const isX = axis === "x";
  const m0 = isX ? moving.x : moving.y;
  const mSize = isX ? moving.width : moving.height;
  const m1 = m0 + mSize / 2;
  const m2 = m0 + mSize;

  let bestShift = 0;
  let bestAbs = Number.POSITIVE_INFINITY;
  let bestLine = 0;
  let kind: 0 | 1 | 2 | 3 = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    const t0 = isX ? target.x : target.y;
    const tSize = isX ? target.width : target.height;
    const t1 = t0 + tSize / 2;
    const t2 = t0 + tSize;

    // Preserve exact iteration order: t0 -> (m0, m1, m2), t1 -> (m0, m1, m2), t2 -> (m0, m1, m2).
    let shift = t0 - m0;
    let abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t0; kind = 1;
    }
    shift = t0 - m1;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t0; kind = 1;
    }
    shift = t0 - m2;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t0; kind = 1;
    }

    shift = t1 - m0;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t1; kind = 1;
    }
    shift = t1 - m1;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t1; kind = 1;
    }
    shift = t1 - m2;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t1; kind = 1;
    }

    shift = t2 - m0;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t2; kind = 1;
    }
    shift = t2 - m1;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t2; kind = 1;
    }
    shift = t2 - m2;
    abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; bestLine = t2; kind = 1;
    }
  }

  let spaceLeft = 0;
  let spaceRight = 0;
  if (options.spacing === true) {
    const lo = isX ? moving.y : moving.x;
    const hi = lo + (isX ? moving.height : moving.width);
    const centre = m1;
    let hasBefore = false;
    let beforeEnd = 0;
    let hasAfter = false;
    let afterStart = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const box = targets[i]!;
      const oStart = isX ? box.y : box.x;
      const oEnd = oStart + (isX ? box.height : box.width);
      if (oStart < hi && oEnd > lo) {
        const bStart = isX ? box.x : box.y;
        const bEnd = bStart + (isX ? box.width : box.height);
        if (bEnd <= centre && (!hasBefore || bEnd > beforeEnd)) {
          hasBefore = true;
          beforeEnd = bEnd;
        }
        if (bStart >= centre && (!hasAfter || bStart < afterStart)) {
          hasAfter = true;
          afterStart = bStart;
        }
      }
    }
    if (hasBefore && hasAfter) {
      const room = afterStart - beforeEnd - mSize;
      if (room >= 0) {
        const shift = beforeEnd + room / 2 - m0;
        const abs = Math.abs(shift);
        if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
          bestShift = shift;
          bestAbs = abs;
          kind = 2;
          spaceLeft = beforeEnd;
          spaceRight = afterStart;
        }
      }
    }
  }

  const grid = options.grid;
  if (grid !== undefined && grid > 0) {
    const shift = Math.round(m0 / grid) * grid - m0;
    const abs = Math.abs(shift);
    if (abs <= threshold && (kind === 0 || abs < bestAbs)) {
      bestShift = shift;
      kind = 3;
    }
  }

  return { shift: bestShift, kind, line: bestLine, spaceLeft, spaceRight };
}

function appendGuides(
  out: SnapGuide[],
  win: AxisWin,
  axis: "x" | "y",
  moved: Rect,
  targets: readonly Rect[],
): void {
  if (win.kind === 1) {
    out.push(guide(axis, win.line, moved, targets));
  } else if (win.kind === 2) {
    const isX = axis === "x";
    const other: "x" | "y" = isX ? "y" : "x";
    const at = (isX ? moved.y : moved.x) + (isX ? moved.height : moved.width) / 2;
    const near = isX ? moved.x : moved.y;
    const far = near + (isX ? moved.width : moved.height);
    out.push(
      { axis: other, at, from: win.spaceLeft, to: near },
      { axis: other, at, from: far, to: win.spaceRight },
    );
  }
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
  const x = pickAxis(moving, targets, "x", threshold, options);
  const y = pickAxis(moving, targets, "y", threshold, options);
  const guides: SnapGuide[] = [];
  if (x.kind === 1 || x.kind === 2 || y.kind === 1 || y.kind === 2) {
    const moved = { ...moving, x: moving.x + x.shift, y: moving.y + y.shift };
    appendGuides(guides, x, "x", moved, targets);
    appendGuides(guides, y, "y", moved, targets);
  }
  return {
    dx: dx + x.shift,
    dy: dy + y.shift,
    guides,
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
  let bestShift = 0;
  let bestAbs = Number.POSITIVE_INFINITY;
  let hasBest = false;
  let line: number | undefined;
  const isX = axis === "x";
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    const t0 = isX ? target.x : target.y;
    const tSize = isX ? target.width : target.height;
    const t1 = t0 + tSize / 2;
    const t2 = t0 + tSize;

    let shift = t0 - value;
    let abs = Math.abs(shift);
    if (abs <= threshold && (!hasBest || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; hasBest = true; line = t0;
    }
    shift = t1 - value;
    abs = Math.abs(shift);
    if (abs <= threshold && (!hasBest || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; hasBest = true; line = t1;
    }
    shift = t2 - value;
    abs = Math.abs(shift);
    if (abs <= threshold && (!hasBest || abs < bestAbs)) {
      bestShift = shift; bestAbs = abs; hasBest = true; line = t2;
    }
  }
  if (options.grid !== undefined && options.grid > 0) {
    const shift = Math.round(value / options.grid) * options.grid - value;
    const abs = Math.abs(shift);
    if (abs <= threshold && (!hasBest || abs < bestAbs)) {
      bestShift = shift;
      line = undefined;
    }
  }
  return { value: value + bestShift, line };
}

/** The guide for an edge snapped to `line`, spanning the resized box and the targets on that line. */
export function edgeGuide(axis: "x" | "y", line: number, box: Rect, targets: readonly Rect[]): SnapGuide {
  return guide(axis, line, box, targets);
}
