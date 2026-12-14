// Hit testing on a canvas: a point in world units against the bounds of the
// things drawn there. The surface paints a list, a pointer arrives at one point,
// and something has to answer which of the list the pointer is over.
//
// Two rules make the answer deterministic instead of dependent on the order the
// caller happens to look things up:
//
// 1. Bounds are half-open — a point on the left or top edge is inside, a point
//    on the right or bottom edge is not. Two rects that share an edge therefore
//    never both claim the point on it, and the answer does not change when the
//    list is sorted differently. A zero-width or zero-height box is empty rather
//    than a line that catches a click.
// 2. The list is paint order. The first target in the array was painted first,
//    so it sits underneath; the hit is the *last* match. A caller that keeps its
//    list in drawing order gets the visually topmost answer without a sort.
//
// An unusable number is not a hit. A pointer coordinate that is NaN (a synthetic
// event, a pointer that left the surface during a transform) and bounds that are
// infinite both miss rather than accidentally matching at 0.
//
// @experimental — may change in any minor release.

import type { Point, Rect } from "@bevelo/runtime";
import type { Camera } from "./viewport";
import { screenToWorld } from "./viewport";

/** One thing on the canvas that a pointer can land on. */
export interface HitTarget {
  /** What the caller calls it; the hit test returns the whole target. */
  readonly key: string;
  /** Its box, in world units. */
  readonly bounds: Rect;
  /** Whether it may be hit at all; an omitted or true value means yes. A
   * disabled target is skipped without being removed from the list, so the
   * caller's indices stay stable. */
  readonly enabled?: boolean;
}

function usablePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function usableBounds(bounds: Rect): boolean {
  return (
    Number.isFinite(bounds.x) &&
    Number.isFinite(bounds.y) &&
    Number.isFinite(bounds.width) &&
    Number.isFinite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0
  );
}

function containsUsable(bounds: Rect, x: number, y: number): boolean {
  return (
    usableBounds(bounds) &&
    x >= bounds.x &&
    x < bounds.x + bounds.width &&
    y >= bounds.y &&
    y < bounds.y + bounds.height
  );
}

/**
 * Whether a world point is inside a box, with the right and bottom edges
 * excluded.
 *
 * The exclusion is what keeps the answer stable for adjacent rects. It also
 * means a 1-unit box contains exactly one coordinate, which is the same rule a
 * painted pixel follows.
 */
export function containsPoint(bounds: Rect, point: Point): boolean {
  return usablePoint(point) && containsUsable(bounds, point.x, point.y);
}

/**
 * The topmost hit target under a world point, or undefined when nothing is
 * there.
 *
 * The search runs from the end of the list because the list is paint order: the
 * last target painted is the one in front.
 */
export function hitTest(
  point: Point,
  targets: readonly HitTarget[],
): HitTarget | undefined {
  if (!usablePoint(point)) {
    return undefined;
  }
  const { x, y } = point;
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const target = targets[index];
    if (target !== undefined && target.enabled !== false && containsUsable(target.bounds, x, y)) {
      return target;
    }
  }
  return undefined;
}

/** Every hit target under a world point, topmost first. */
export function hitTestAll(
  point: Point,
  targets: readonly HitTarget[],
): readonly HitTarget[] {
  if (!usablePoint(point)) {
    return [];
  }
  const { x, y } = point;
  const hits: HitTarget[] = [];
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const target = targets[index];
    if (target !== undefined && target.enabled !== false && containsUsable(target.bounds, x, y)) {
      hits.push(target);
    }
  }
  return hits;
}

/**
 * The topmost hit target under a point in CSS pixels on the surface.
 *
 * This is the call a pointer handler makes: the event carries screen
 * coordinates, and the camera knows what world coordinates they are, so the
 * handler never converts by hand and never uses the wrong camera.
 */
export function hitTestScreen(
  camera: Camera,
  screenPoint: Point,
  targets: readonly HitTarget[],
): HitTarget | undefined {
  if (!usablePoint(screenPoint)) {
    return undefined;
  }
  return hitTest(screenToWorld(camera, screenPoint), targets);
}
