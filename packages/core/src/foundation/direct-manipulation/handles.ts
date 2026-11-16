// The eight resize grips and the one rotate grip: where they sit, which edges
// they move, and which of them a pointer is over.
//
// The reference kit writes the compass points out in its markup and computes the
// hit maths inside the resize primitive; the cropper in this kit writes the same
// eight names in its own file and marks them aria-hidden because nothing can grab
// them. A handle is a place with a size and a meaning, so it is data here: the
// vocabulary, the point each one sits at, and the hit test that answers "which
// grip did the pointer land on" — the same call answers hover and press, which is
// the only way the two can agree.
//
// The compass order is clockwise from the top-left, the order the cropper's own
// markup already uses and the order a stylesheet's selectors read; a list in a
// different order would make the tie-break below depend on which file you read.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Point, Rect } from "./geometry";

/**
 * The grips a resize shows, clockwise from the top-left corner. Corners and
 * edges in one list because they share a hit test and a drag; the maths that
 * treats them differently is in resize.ts.
 */
export const RESIZE_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

/** One resize grip, by compass point. */
export type ResizeHandle = (typeof RESIZE_HANDLES)[number];

/** Every grip on a manipulated element, including the one that rotates it. */
export type HandlePosition = ResizeHandle | "rotate";

/** The distance above the top edge at which the rotate grip sits, in local units. */
export const DEFAULT_ROTATE_OFFSET = 24;

/** Which edges a grip moves; the edges it does not move are the anchors. */
export interface HandleEdges {
  readonly west: boolean;
  readonly north: boolean;
  readonly east: boolean;
  readonly south: boolean;
}

/** A grip and the point it sits at, in the element's own space. */
export interface HandlePoint {
  readonly handle: HandlePosition;
  readonly point: Point;
}

/** What the geometry of a handle needs to know. */
export interface HandleOptions {
  /** How far above the top edge the rotate grip sits; defaults to {@link DEFAULT_ROTATE_OFFSET}. */
  readonly rotateOffset?: number;
}

/** What a hit test needs to know. */
export interface HandleHitOptions extends HandleOptions {
  /** The side of a grip's square hit area, in *screen* pixels. */
  readonly hitSize: number;
  /**
   * The zoom of the surface the element is on. The hit area is divided by it, so
   * a grip stays the same size under the pointer however far the canvas is
   * zoomed in — a hit area that scales with the artwork becomes useless at 8x.
   * A broken or negative zoom is read as 1.
   */
  readonly zoom?: number;
  /** Whether the element offers a rotate grip; defaults to true. */
  readonly rotate?: boolean;
}

/** Whether a string names a resize grip. */
export function isResizeHandle(value: string): value is ResizeHandle {
  return (RESIZE_HANDLES as readonly string[]).includes(value);
}

/**
 * The edges a grip moves.
 *
 * `includes` on the compass name, rather than a table: the name already says
 * which sides it touches, and a table is one more place to get "sw" wrong.
 */
export function handleEdges(handle: ResizeHandle): HandleEdges {
  return {
    west: handle.includes("w"),
    north: handle.includes("n"),
    east: handle.includes("e"),
    south: handle.includes("s"),
  };
}

/**
 * The direction each axis moves in when the grip is nudged: -1 towards the
 * origin, 1 away from it, 0 for an axis the grip does not own.
 *
 * A keyboard nudge and a pointer delta use the same sign, which is why the base
 * is this arithmetic and not a per-grip table.
 */
export function handleSigns(handle: ResizeHandle): Point {
  const edges = handleEdges(handle);
  return {
    x: edges.west ? -1 : edges.east ? 1 : 0,
    y: edges.north ? -1 : edges.south ? 1 : 0,
  };
}

/**
 * Where one grip sits, in the element's own space.
 *
 * A broken rect places its grips at NaN: the hit test then refuses to find them,
 * so a component in a broken state shows no grab targets instead of targets in
 * the wrong place.
 */
export function handlePoint(
  rect: Rect,
  handle: HandlePosition,
  options: HandleOptions = {},
): Point {
  const offset = options.rotateOffset ?? DEFAULT_ROTATE_OFFSET;
  if (handle === "rotate") {
    return { x: rect.x + rect.width / 2, y: rect.y - offset };
  }
  const edges = handleEdges(handle);
  return {
    x: edges.west ? rect.x : edges.east ? rect.x + rect.width : rect.x + rect.width / 2,
    y: edges.north ? rect.y : edges.south ? rect.y + rect.height : rect.y + rect.height / 2,
  };
}

/** Every grip's point, in {@link RESIZE_HANDLES} order followed by the rotate grip. */
export function handlePoints(rect: Rect, options: HandleOptions = {}): readonly HandlePoint[] {
  const points: HandlePoint[] = RESIZE_HANDLES.map((handle) => ({
    handle,
    point: handlePoint(rect, handle, options),
  }));
  points.push({ handle: "rotate", point: handlePoint(rect, "rotate", options) });
  return points;
}

/** How a grip ranks when two hit areas overlap: the corner is the more precise intent. */
const HANDLE_RANK: Readonly<Record<HandlePosition, number>> = {
  nw: 0,
  ne: 0,
  se: 0,
  sw: 0,
  n: 1,
  e: 1,
  s: 1,
  w: 1,
  rotate: 2,
};

/**
 * The grip a point is over, or undefined.
 *
 * Two rules decide the answer where the hit areas overlap. Corners outrank edges:
 * on a box smaller than its grips every target overlaps, and without the rank an
 * edge would swallow the corner exactly where a user aims at it. The
 * rotate grip ranks last because it sits outside the box and can only overlap a
 * corner on a box smaller than a finger. Ties then go to the nearest grip and,
 * failing that, to the canonical order — a hover highlight that flips between two
 * equally near grips would flicker on every pointer move.
 *
 * The hit area is a square, not a circle: it is the grip element's own box, and a
 * circle would answer "no grip" on the corners of that box, which are visibly
 * inside it. A hit size of 0 or less, a broken point or a broken rect answers
 * undefined, so a gesture never starts from a target nobody can see.
 */
export function handleAt(
  point: Point,
  rect: Rect,
  options: HandleHitOptions,
): HandlePosition | undefined {
  const hitSize = options.hitSize;
  if (!Number.isFinite(hitSize) || hitSize <= 0) {
    return undefined;
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return undefined;
  }
  const zoom = options.zoom !== undefined && Number.isFinite(options.zoom) && options.zoom > 0 ? options.zoom : 1;
  const half = hitSize / zoom / 2;
  let best: HandlePosition | undefined;
  let bestRank = Number.POSITIVE_INFINITY;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of handlePoints(rect, options)) {
    if (candidate.handle === "rotate" && options.rotate === false) {
      continue;
    }
    const dx = point.x - candidate.point.x;
    const dy = point.y - candidate.point.y;
    if (!(Math.abs(dx) <= half) || !(Math.abs(dy) <= half)) {
      continue;
    }
    const rank = HANDLE_RANK[candidate.handle];
    const distance = dx * dx + dy * dy;
    if (rank < bestRank || (rank === bestRank && distance < bestDistance)) {
      best = candidate.handle;
      bestRank = rank;
      bestDistance = distance;
    }
  }
  return best;
}
