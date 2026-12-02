// Collision is a pure function over rects: given what is being dragged and what
// it could land on, which one wins and by how much. No element, no sensor, no
// subscription — which is what makes every strategy testable with objects.
//
// Score convention: every strategy ranks candidates so that a LOWER score is
// better, and ties are broken by the candidate's index in the input order. The
// number is only comparable inside one strategy's result; the strategies measure
// different things (centre distance, overlap area, edge distance).
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect } from "./geometry";
import { center, intersectionArea, rectContains } from "./geometry";

/** A drop candidate: the identity the session knows it by, and its measured rect. */
export interface CollisionCandidate {
  readonly id: string;
  readonly rect: Rect;
}

/**
 * A 2D uniform grid spatial index over {@link CollisionCandidate}s.
 *
 * Pre-indexes candidate bounding boxes into spatial hash cells so point and
 * rect collision checks avoid scanning every item on large boards or lists.
 */
export interface SpatialIndex {
  readonly size: number;
  queryRect(rect: Rect): readonly CollisionCandidate[];
  queryPoint(point: Point): readonly CollisionCandidate[];
}

const GRID_BIAS = 33_554_432;
const GRID_STRIDE = 67_108_864;
const MAX_RECT_CELLS = 256;

function hashCell(cx: number, cy: number): number | undefined {
  if (cx <= -GRID_BIAS || cx >= GRID_BIAS || cy <= -GRID_BIAS || cy >= GRID_BIAS) {
    return undefined;
  }
  return (cx + GRID_BIAS) * GRID_STRIDE + (cy + GRID_BIAS);
}

function defaultCellSize(candidates: readonly CollisionCandidate[]): number {
  let sum = 0;
  let count = 0;
  for (const candidate of candidates) {
    const { width, height } = candidate.rect;
    if (Number.isFinite(width) && width > 0) {
      sum += width;
      count += 1;
    }
    if (Number.isFinite(height) && height > 0) {
      sum += height;
      count += 1;
    }
  }
  if (count === 0) return 64;
  return Math.min(512, Math.max(32, Math.round(sum / count)));
}

/**
 * Builds a uniform 2D spatial hash grid for fast collision pre-filtering.
 *
 * Candidates with non-finite geometry are excluded from spatial cells so they
 * never match or pollute cell bounds. Returned query results preserve ascending
 * candidate input order so tie-breaking matches linear scans deterministically.
 */
export function createSpatialIndex(
  candidates: readonly CollisionCandidate[],
  cellSize?: number,
): SpatialIndex {
  const step =
    cellSize !== undefined && Number.isFinite(cellSize) && cellSize > 0
      ? cellSize
      : defaultCellSize(candidates);
  const cells = new Map<number, number[]>();
  const len = candidates.length;

  for (let index = 0; index < len; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined) continue;
    const { x, y, width, height } = candidate.rect;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height)
    ) {
      continue;
    }
    const left = Math.min(x, x + width);
    const right = Math.max(x, x + width);
    const top = Math.min(y, y + height);
    const bottom = Math.max(y, y + height);
    const minCx = Math.floor(left / step);
    const maxCx = Math.floor(right / step);
    const minCy = Math.floor(top / step);
    const maxCy = Math.floor(bottom / step);

    if ((maxCx - minCx + 1) * (maxCy - minCy + 1) > MAX_RECT_CELLS) {
      continue;
    }
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cy = minCy; cy <= maxCy; cy += 1) {
        const key = hashCell(cx, cy);
        if (key === undefined) continue;
        let bucket = cells.get(key);
        if (bucket === undefined) {
          bucket = [];
          cells.set(key, bucket);
        }
        bucket.push(index);
      }
    }
  }

  const seen = new Uint32Array(len);
  let epoch = 1;

  function nextEpoch(): number {
    epoch += 1;
    if (epoch === 0) {
      seen.fill(0);
      epoch = 1;
    }
    return epoch;
  }

  return {
    size: len,

    queryRect(rect: Rect): readonly CollisionCandidate[] {
      if (len === 0) return [];
      const { x, y, width, height } = rect;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height)
      ) {
        return [];
      }
      const left = Math.min(x, x + width);
      const right = Math.max(x, x + width);
      const top = Math.min(y, y + height);
      const bottom = Math.max(y, y + height);
      const minCx = Math.floor(left / step);
      const maxCx = Math.floor(right / step);
      const minCy = Math.floor(top / step);
      const maxCy = Math.floor(bottom / step);
      if ((maxCx - minCx + 1) * (maxCy - minCy + 1) > MAX_RECT_CELLS) {
        return candidates;
      }

      const mark = nextEpoch();
      const indices: number[] = [];
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        for (let cy = minCy; cy <= maxCy; cy += 1) {
          const key = hashCell(cx, cy);
          if (key === undefined) continue;
          const bucket = cells.get(key);
          if (bucket === undefined) continue;
          for (const idx of bucket) {
            if (seen[idx] !== mark) {
              seen[idx] = mark;
              indices.push(idx);
            }
          }
        }
      }
      if (indices.length > 1) {
        indices.sort((a, b) => a - b);
      }
      const out: CollisionCandidate[] = new Array(indices.length);
      for (let i = 0; i < indices.length; i += 1) {
        out[i] = candidates[indices[i]!]!;
      }
      return out;
    },

    queryPoint(point: Point): readonly CollisionCandidate[] {
      if (len === 0 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
      const key = hashCell(Math.floor(point.x / step), Math.floor(point.y / step));
      if (key === undefined) return [];
      const bucket = cells.get(key);
      if (bucket === undefined) return [];
      const out: CollisionCandidate[] = new Array(bucket.length);
      for (let i = 0; i < bucket.length; i += 1) {
        out[i] = candidates[bucket[i]!]!;
      }
      return out;
    },
  };
}

/**
 * What a strategy gets to look at.
 *
 * The active rect is the item's rect moved by the drag delta, so a strategy never
 * needs to know about the drag itself. Candidates are the droppable rects, and
 * they MAY include the active item's own slot: a sortable row is draggable and
 * droppable under one id, so its untransformed rect competes like any other
 * candidate's. That self-candidate is what makes "still home" answerable: the
 * translated centre is closest to the home slot's centre until the drag has
 * visibly entered a neighbour's territory, and the winner is then simply the
 * nearest centre, exactly dnd-kit's closestCenter over droppableContainers.
 * A caller whose active item holds no droppable role simply never offers its
 * rect as a candidate.
 */
export interface CollisionInput {
  readonly active: {
    readonly id: string;
    readonly rect: Rect;
  };
  readonly candidates: readonly CollisionCandidate[];
  /** Latest pointer coordinates when driven by a pointer sensor. */
  readonly pointer?: Point;
  /** Optional pre-built spatial index over `candidates` for fast overlap/point queries. */
  readonly spatialIndex?: SpatialIndex;
}

/** A strategy's answer: the winning candidate and how it scored. */
export interface Collision {
  readonly id: string;
  readonly score: number;
}

/** Picks a drop target for one drag position. Pure: same input, same output. */
export type Strategy = (input: CollisionInput) => Collision | undefined;

/**
 * Ranks candidates by a score where lower is better, keeping the first on a tie.
 * Extracted so every strategy breaks ties the same way (by input index) instead
 * of each one drifting to its own comparison.
 */
function rank(
  candidates: readonly CollisionCandidate[],
  score: (candidate: CollisionCandidate) => number | undefined,
): Collision | undefined {
  let best: Collision | undefined;
  for (const candidate of candidates) {
    const value = score(candidate);
    // undefined means "this candidate does not qualify at all"; NaN means the
    // measurement is broken. Neither may ever become a drop target.
    if (value === undefined || Number.isNaN(value)) continue;
    // Strictly less keeps the earlier candidate on a tie, which is the
    // documented tie-break for every strategy.
    if (best === undefined || value < best.score) {
      best = { id: candidate.id, score: value };
    }
  }
  return best;
}

/**
 * Centre-to-centre distance. The default for free-form drags: it behaves the
 * same whichever direction the pointer approaches from, and needs no overlap.
 */
export function closestCenter(input: CollisionInput): Collision | undefined {
  const active = center(input.active.rect);
  let bestId: string | undefined;
  let bestSq = Number.POSITIVE_INFINITY;
  for (const candidate of input.candidates) {
    const other = center(candidate.rect);
    const dx = other.x - active.x;
    const dy = other.y - active.y;
    const sq = dx * dx + dy * dy;
    if (Number.isNaN(sq)) continue;
    if (bestId === undefined || sq < bestSq) {
      bestId = candidate.id;
      bestSq = sq;
    }
  }
  return bestId === undefined ? undefined : { id: bestId, score: Math.sqrt(bestSq) };
}

/**
 * Distance between the nearest pair of corners.
 *
 * Uses closed-form orthogonal corner extrema instead of allocating corner arrays.
 */
export function closestCorners(input: CollisionInput): Collision | undefined {
  const a = input.active.rect;
  const ax1 = a.x;
  const ax2 = a.x + a.width;
  const ay1 = a.y;
  const ay2 = a.y + a.height;
  let bestId: string | undefined;
  let bestSq = Number.POSITIVE_INFINITY;
  for (const candidate of input.candidates) {
    const b = candidate.rect;
    const bx1 = b.x;
    const bx2 = b.x + b.width;
    const by1 = b.y;
    const by2 = b.y + b.height;
    const dx = Math.min(
      Math.abs(ax1 - bx1),
      Math.abs(ax1 - bx2),
      Math.abs(ax2 - bx1),
      Math.abs(ax2 - bx2),
    );
    const dy = Math.min(
      Math.abs(ay1 - by1),
      Math.abs(ay1 - by2),
      Math.abs(ay2 - by1),
      Math.abs(ay2 - by2),
    );
    const sq = dx * dx + dy * dy;
    if (Number.isNaN(sq)) continue;
    if (bestId === undefined || sq < bestSq) {
      bestId = candidate.id;
      bestSq = sq;
    }
  }
  return bestId === undefined ? undefined : { id: bestId, score: Math.sqrt(bestSq) };
}

/**
 * Largest overlapping area, scored as the negated area so that lower-is-better
 * still holds across strategies. Requires actual overlap, so it is the strictest
 * of the strategies: nothing is returned when the drag is between two items.
 */
export function rectIntersection(input: CollisionInput): Collision | undefined {
  const pool =
    input.spatialIndex !== undefined
      ? input.spatialIndex.queryRect(input.active.rect)
      : input.candidates;
  return rank(pool, (candidate) => {
    const area = intersectionArea(input.active.rect, candidate.rect);
    // Score -0 would look like a hit; a candidate with no shared area is simply
    // not an answer for this strategy.
    return area > 0 ? -area : undefined;
  });
}

function scorePointerWithin(
  candidates: readonly CollisionCandidate[],
  point: Point,
): Collision | undefined {
  let best: Collision | undefined;
  for (const candidate of candidates) {
    if (!rectContains(candidate.rect, point)) continue;
    const area = Math.abs(candidate.rect.width * candidate.rect.height);
    if (Number.isNaN(area)) continue;
    if (best === undefined || area < best.score) best = { id: candidate.id, score: area };
  }
  return best;
}

/**
 * The candidate the pointer is inside, scored by area so the smallest (most
 * specific) box wins; a point inside nested targets belongs to the innermost.
 *
 * Accepts either a fixed {@link Point} (returning a {@link Strategy}) or a live
 * {@link CollisionInput} directly (reading `input.pointer` and falling back to
 * `center(input.active.rect)`).
 */
export function pointerWithin(point: Point): Strategy;
export function pointerWithin(input: CollisionInput): Collision | undefined;
export function pointerWithin(
  pointOrInput: Point | CollisionInput,
): Strategy | Collision | undefined {
  if ("active" in pointOrInput) {
    const point = pointOrInput.pointer ?? center(pointOrInput.active.rect);
    const pool =
      pointOrInput.spatialIndex !== undefined
        ? pointOrInput.spatialIndex.queryPoint(point)
        : pointOrInput.candidates;
    return scorePointerWithin(pool, point);
  }
  const point = pointOrInput;
  return (input) => {
    const pool =
      input.spatialIndex !== undefined
        ? input.spatialIndex.queryPoint(point)
        : input.candidates;
    return scorePointerWithin(pool, point);
  };
}

/** Which side of a candidate the active item is nearest to. */
export type Edge = "top" | "right" | "bottom" | "left";

/** Options for {@link closestEdge}; the inset is a single value, declared once. */
export interface ClosestEdgeOptions {
  /**
   * Shrinks each candidate before measuring, so a drag only registers near the
   * inside of an edge. 0 measures the true edge.
   */
  readonly inset?: number;
}

/**
 * The edge of a rect nearest to a point, plus the distance to it.
 *
 * Distance is perpendicular to each edge but clamped to the edge's length, so a
 * point beyond a corner is measured from that corner rather than from an
 * infinite line. Ties are resolved in the order top, right, bottom, left: a
 * stable order is worth more here than a clever one, because the caller uses the
 * answer to decide before/after.
 */
function edgeHit(rect: Rect, point: Point, inset: number): { edge: Edge; distance: number } {
  // The inset shrinks the rect first, so an inset edge is measured inside the
  // element: a ring, not a border.
  const x = rect.x + inset;
  const y = rect.y + inset;
  const width = rect.width - inset * 2;
  const height = rect.height - inset * 2;
  const left = Math.min(x, x + width);
  const right = Math.max(x, x + width);
  const top = Math.min(y, y + height);
  const bottom = Math.max(y, y + height);

  // Clamp the point onto each edge's extent so corners are measured from the
  // corner, then take the straight-line distance to that edge.
  const nearestX = Math.min(Math.max(point.x, left), right);
  const nearestY = Math.min(Math.max(point.y, top), bottom);

  let edge: Edge = "top";
  let distance = Math.hypot(nearestX - point.x, top - point.y);
  const rightDistance = Math.hypot(right - point.x, nearestY - point.y);
  const bottomDistance = Math.hypot(nearestX - point.x, bottom - point.y);
  const leftDistance = Math.hypot(left - point.x, nearestY - point.y);
  if (rightDistance < distance) {
    edge = "right";
    distance = rightDistance;
  }
  if (bottomDistance < distance) {
    edge = "bottom";
    distance = bottomDistance;
  }
  if (leftDistance < distance) {
    edge = "left";
    distance = leftDistance;
  }
  return { edge, distance };
}

/** The edge of a rect nearest to a point; see the note on distance above. */
export function nearestEdge(rect: Rect, point: Point, inset = 0): Edge {
  return edgeHit(rect, point, inset).edge;
}

const signedStrategies = new WeakSet<Strategy>();

/**
 * The candidate whose nearest edge is closest to the active centre, used by a
 * sortable list to decide whether the item belongs before or after it.
 *
 * The score is signed: negative when the winning edge is top/left (the active
 * item is before the candidate), positive when it is bottom/right (after). One
 * number carries both "how close" and "which side"; a caller that needs the edge
 * itself calls nearestEdge with the same inset.
 */
export function closestEdge(options: ClosestEdgeOptions = {}): Strategy {
  const inset = options.inset ?? 0;
  const strategy: Strategy = (input) => {
    const active = center(input.active.rect);
    let best: Collision | undefined;
    for (const candidate of input.candidates) {
      const hit = edgeHit(candidate.rect, active, inset);
      const score = hit.edge === "top" || hit.edge === "left" ? -hit.distance : hit.distance;
      if (Number.isNaN(score)) continue;
      if (best === undefined || Math.abs(score) < Math.abs(best.score)) {
        best = { id: candidate.id, score };
      }
    }
    return best;
  };
  signedStrategies.add(strategy);
  return strategy;
}

/**
 * Tries strategies in order and keeps the first answer.
 *
 * This is how a sortable list says "stay on my axis when possible, but fall back
 * to plain centre distance when nothing shares the axis" without the strategies
 * knowing about each other.
 */
export function composeStrategies(...strategies: readonly Strategy[]): Strategy {
  return (input) => {
    for (const strategy of strategies) {
      const hit = strategy(input);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
}

/**
 * A strategy wrapper that dead-bands the answer: the previous winner keeps it
 * until a challenger beats the winner's score by `margin`, a function of the
 * input, so the band can scale with the active item's size on the drag axis.
 *
 * Handles both unsigned strategies (distance, area) and signed distance
 * strategies such as {@link closestEdge} where magnitude measures proximity.
 */
export function withHysteresis(
  strategy: Strategy,
  margin: (input: CollisionInput) => number,
): Strategy {
  const isSigned = signedStrategies.has(strategy);
  let stick: { readonly activeId: string; readonly id: string } | undefined;
  return (input) => {
    const hit = strategy(input);
    if (hit === undefined) {
      stick = undefined;
      return undefined;
    }
    const incumbent =
      stick !== undefined && stick.activeId === input.active.id ? stick.id : undefined;
    if (incumbent !== undefined && incumbent !== hit.id) {
      let incumbentCandidate: CollisionCandidate | undefined;
      for (const candidate of input.candidates) {
        if (candidate.id === incumbent) {
          incumbentCandidate = candidate;
          break;
        }
      }
      if (incumbentCandidate !== undefined) {
        const incumbentHit = strategy({
          active: input.active,
          candidates: [incumbentCandidate],
          ...(input.pointer === undefined ? {} : { pointer: input.pointer }),
        });
        const band = Math.max(0, margin(input));
        if (incumbentHit !== undefined) {
          const hitMagnitude = isSigned ? Math.abs(hit.score) : hit.score;
          const incumbentMagnitude = isSigned
            ? Math.abs(incumbentHit.score)
            : incumbentHit.score;
          if (hitMagnitude >= incumbentMagnitude - band) {
            return { id: incumbent, score: incumbentHit.score };
          }
        }
      }
    }
    stick = { activeId: input.active.id, id: hit.id };
    return hit;
  };
}
