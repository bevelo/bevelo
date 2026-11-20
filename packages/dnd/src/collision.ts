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
 * What a strategy gets to look at.
 *
 * The active rect is the item's rect moved by the drag delta, so a strategy never
 * needs to know about the drag itself. Candidates are the droppable rects, and
 * they MAY include the active item's own slot: a sortable row is draggable and
 * droppable under one id, so its untransformed rect competes like any other
 * candidate's. That self-candidate is what makes "still home" answerable — the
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
  return rank(input.candidates, (candidate) => {
    const other = center(candidate.rect);
    return Math.hypot(other.x - active.x, other.y - active.y);
  });
}

/**
 * Distance between the nearest pair of corners.
 *
 * Rejected alternative: reusing closestCenter. Corner distance is the better
 * proxy when items are very different sizes (a tall card next to a short one),
 * because it compares the shapes rather than their midpoints.
 */
export function closestCorners(input: CollisionInput): Collision | undefined {
  const active = corners(input.active.rect);
  return rank(input.candidates, (candidate) => {
    const other = corners(candidate.rect);
    let nearest = Number.POSITIVE_INFINITY;
    for (const a of active) {
      for (const b of other) {
        const distance = Math.hypot(b.x - a.x, b.y - a.y);
        if (distance < nearest) nearest = distance;
      }
    }
    return nearest;
  });
}

/**
 * Largest overlapping area, scored as the negated area so that lower-is-better
 * still holds across strategies. Requires actual overlap, so it is the strictest
 * of the strategies: nothing is returned when the drag is between two items.
 */
export function rectIntersection(input: CollisionInput): Collision | undefined {
  return rank(input.candidates, (candidate) => {
    const area = intersectionArea(input.active.rect, candidate.rect);
    // Score -0 would look like a hit; a candidate with no shared area is simply
    // not an answer for this strategy.
    return area > 0 ? -area : undefined;
  });
}

/**
 * The candidate the pointer is inside, scored by area so the smallest (most
 * specific) box wins; a point inside nested targets belongs to the innermost.
 *
 * Takes the point when the strategy is created rather than reading it off the
 * input: the input describes geometry, and the pointer is a property of the
 * interaction, so a binding that knows the pointer builds this once per drag.
 */
export function pointerWithin(point: Point): Strategy {
  return (input) => {
    let best: Collision | undefined;
    for (const candidate of input.candidates) {
      if (!rectContains(candidate.rect, point)) continue;
      const area = candidate.rect.width * candidate.rect.height;
      if (best === undefined || area < best.score) best = { id: candidate.id, score: area };
    }
    return best;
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
  return (input) => {
    const active = center(input.active.rect);
    let best: Collision | undefined;
    for (const candidate of input.candidates) {
      const hit = edgeHit(candidate.rect, active, inset);
      const score = hit.edge === "top" || hit.edge === "left" ? -hit.distance : hit.distance;
      if (best === undefined || Math.abs(score) < Math.abs(best.score)) {
        best = { id: candidate.id, score };
      }
    }
    return best;
  };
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
 * until a challenger beats the winner's score by `margin` — a function of the
 * input, so the band can scale with the active item's size on the drag axis.
 *
 * Pointer samples jitter by a pixel or two, and a pure argmin flips the over id
 * back and forth across a slot boundary; every flip restarts the displaced
 * rows' gap motion, which is the shimmer a sortable list shows when the pointer
 * rests on a boundary. Slot measurements are transform-agnostic, so unlike
 * dnd-kit's feedback through measured rects nothing else damps it. The state
 * lives in the returned closure keyed by active id: a host that builds the
 * strategy once per list gets the band for free, and a new drag starts clean.
 */
export function withHysteresis(
  strategy: Strategy,
  margin: (input: CollisionInput) => number,
): Strategy {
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
      // The incumbent's score under the same strategy, asked alone: a winner
      // keeps the answer while the challenger's lead is inside the band.
      const incumbentHit = strategy({
        ...input,
        candidates: input.candidates.filter((candidate) => candidate.id === incumbent),
      });
      const band = Math.max(0, margin(input));
      if (incumbentHit !== undefined && hit.score >= incumbentHit.score - band) {
        return { id: incumbent, score: incumbentHit.score };
      }
    }
    stick = { activeId: input.active.id, id: hit.id };
    return hit;
  };
}

/** The four corners of a rect, clockwise from the top-left. */
function corners(rect: Rect): readonly Point[] {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  return [
    { x: rect.x, y: rect.y },
    { x: right, y: rect.y },
    { x: right, y: bottom },
    { x: rect.x, y: bottom },
  ];
}
