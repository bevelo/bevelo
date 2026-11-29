// Geometry for safe pointer traversal between two hover regions. The corridor
// is a triangle from the point where the pointer left one region to the edge of
// the region it is travelling toward; the target rectangle itself, slightly
// expanded, is always safe.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** A point in viewport pixels. */
export interface SafeTraversalPoint {
  readonly x: number;
  readonly y: number;
}

/** A rectangle in viewport pixels. */
export interface SafeTraversalRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One polygon vertex list in viewport pixels. */
export type SafeTraversalPolygon = readonly SafeTraversalPoint[];

function right(rect: SafeTraversalRect): number {
  return rect.x + rect.width;
}

function bottom(rect: SafeTraversalRect): number {
  return rect.y + rect.height;
}

/** Whether a point is inside a rectangle expanded by `buffer` on every side. */
export function pointInSafeRect(
  point: SafeTraversalPoint,
  rect: SafeTraversalRect,
  buffer = 0,
): boolean {
  return point.x >= rect.x - buffer &&
    point.x <= right(rect) + buffer &&
    point.y >= rect.y - buffer &&
    point.y <= bottom(rect) + buffer;
}

/** Whether a point is inside a polygon, including its boundary. */
export function pointInSafePolygon(point: SafeTraversalPoint, polygon: SafeTraversalPolygon): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if (a === undefined || b === undefined) continue;
    const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
    const withinX = point.x >= Math.min(a.x, b.x) - 0.5 && point.x <= Math.max(a.x, b.x) + 0.5;
    const withinY = point.y >= Math.min(a.y, b.y) - 0.5 && point.y <= Math.max(a.y, b.y) + 0.5;
    if (Math.abs(cross) <= 0.5 && withinX && withinY) return true;
    const intersects = (a.y > point.y) !== (b.y > point.y) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Builds the corridor toward the target edge facing `origin`.
 *
 * The side is inferred from the dominant vector from the target's centre back
 * to the origin. A popup to the right therefore uses its left edge, a popup
 * below uses its top edge, and diagonal placements use whichever relation is
 * stronger. The edge is expanded by `buffer` so anti-aliased gaps and subpixel
 * positioning do not become traps.
 */
export function safeTraversalPolygon(
  origin: SafeTraversalPoint,
  target: SafeTraversalRect,
  buffer = 0,
): SafeTraversalPolygon {
  const centerX = target.x + target.width / 2;
  const centerY = target.y + target.height / 2;
  const dx = origin.x - centerX;
  const dy = origin.y - centerY;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  if (horizontal) {
    const x = dx < 0 ? target.x - buffer : right(target) + buffer;
    return [
      origin,
      { x, y: target.y - buffer },
      { x, y: bottom(target) + buffer },
    ];
  }
  const y = dy < 0 ? target.y - buffer : bottom(target) + buffer;
  return [
    origin,
    { x: target.x - buffer, y },
    { x: right(target) + buffer, y },
  ];
}

/** Whether a point is safe for a corridor toward `target`. */
export function pointInSafeTraversal(
  point: SafeTraversalPoint,
  origin: SafeTraversalPoint,
  target: SafeTraversalRect,
  buffer = 0,
): boolean {
  return pointInSafeRect(point, target, buffer) ||
    pointInSafePolygon(point, safeTraversalPolygon(origin, target, buffer));
}
