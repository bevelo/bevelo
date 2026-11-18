// Connector geometry: how two boxes become a route, how a route becomes the box a connector paints
// in, and how a route's ends become arrowheads. Every function here is pure. Nothing touches the
// DOM or the camera, so the module can be imported and tested in plain Node.
//
// A connector stores its endpoints and its style, never its route. The route is a function of the
// two endpoint boxes and is recomputed each time it is drawn. The box the engine culls, dirties and
// hit-tests by is `bounds`, which followConnectors writes from the same function (connector-follow.ts).
//
// The two routings are the two answers a user can ask for. A straight connector runs centre to
// centre and stops where it leaves each box. An elbow connector is orthogonal: it leaves and enters
// through the edge midpoints that face the other box, and it has no legal orthogonal route when the
// boxes overlap, so it has none at all rather than a diagonal fallback.
//
// Degenerate input is answered, not thrown on. Two boxes that touch share no area and do have a
// route. A zero-size box that sits inside another one shares no area either, but it has no route,
// because neither box is separated from the other on any axis. Non-finite numbers have no route.
//
// @experimental — the connector model is new; the shape may change in any minor release.

import { intersectRects } from "@ui-kit/core";
import type { Point, Rect } from "@ui-kit/core";
import type { CanvasElement } from "./types";

/** How a connector runs between its two boxes. */
export type ConnectorRouting = "straight" | "elbow";

/** Which ends of a connector carry an arrowhead. `end` is the one at `toId`. */
export type ConnectorArrow = "none" | "end" | "start" | "both";

/**
 * The fields a connector element carries, on top of the three every element has.
 *
 * The host's element type extends this, and the host's {@link ConnectorPredicate} says which
 * elements are connectors. The engine never reads these fields; only the connector helpers do.
 */
export interface CanvasConnectorFields {
  /** The element the connector starts at. Must not itself be a connector. */
  readonly fromId: string;
  /** The element the connector ends at. Must not itself be a connector. */
  readonly toId: string;
  readonly routing: ConnectorRouting;
  readonly arrow: ConnectorArrow;
  /** World units. Finite and greater than zero for a connector that is drawn. */
  readonly strokeWidth: number;
}

/**
 * Whether an element is a connector.
 *
 * One definition per host. The host passes the same function to `createCanvasSession` and to
 * `followConnectors`, so the session and the follower never disagree about which elements are
 * connectors. A connector is never a valid endpoint.
 */
export type ConnectorPredicate<T extends CanvasElement> = (element: T) => element is T & CanvasConnectorFields;

/**
 * How far a connector's box reaches past its route, in multiples of its stroke width.
 *
 * The painted extent is the stroke (half a width on each side) plus the arrowheads. An arrowhead's
 * vertices sit at most `sqrt(L² + W²)` from its tip, where L and W are the arrow's length and
 * half-width (below); with L = 5 and W = 2.5 that is about 5.59 widths, so 6 covers it. A stroke's
 * miter join reaches at most half a width times the default miter limit of 10, which is 5 widths.
 */
export const CONNECTOR_REACH_FACTOR = 6;

/** An arrowhead's length, in multiples of the connector's stroke width. */
export const ARROW_LENGTH_FACTOR = 5;

/** An arrowhead's half-width, in multiples of the connector's stroke width. */
export const ARROW_HALF_WIDTH_FACTOR = 2.5;

/** A box has a usable extent: finite on every side, with no negative size. */
export function isUsableBox(box: Rect): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width >= 0 &&
    box.height >= 0
  );
}

/** A stroke width a connector can be drawn with: finite and positive. */
export function isUsableStroke(strokeWidth: number): boolean {
  return Number.isFinite(strokeWidth) && strokeWidth > 0;
}

/** The centre of a box. */
export function centreOf(box: Rect): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Whether two boxes share a region of positive area.
 *
 * Boxes that only touch along an edge or a corner do not overlap, and neither do zero-size boxes.
 * The rule is core's {@link intersectRects}, which is the one the engine culls by, so a connector
 * is refused exactly where the canvas would call the two boxes intersecting.
 */
export function overlaps(a: Rect, b: Rect): boolean {
  return intersectRects(a, b) !== undefined;
}

/**
 * The point where a ray from a box's centre leaves the box.
 *
 * The ray runs from the centre toward `toward`. Whether `toward` lies inside the box does not
 * matter: the answer is always on the boundary. When `toward` is the centre there is no direction,
 * so the centre comes back. A zero-size box has its centre as its only point, so it gives the
 * centre too.
 */
export function exitPoint(box: Rect, toward: Point): Point {
  const centre = centreOf(box);
  const dx = toward.x - centre.x;
  const dy = toward.y - centre.y;
  if (dx === 0 && dy === 0) return centre;
  // The ray leaves through whichever side it reaches first. Each axis with a non-zero component
  // gives the parameter at which the ray crosses that axis's half-extent.
  let t = Number.POSITIVE_INFINITY;
  if (dx !== 0) t = Math.min(t, box.width / 2 / Math.abs(dx));
  if (dy !== 0) t = Math.min(t, box.height / 2 / Math.abs(dy));
  return { x: centre.x + dx * t, y: centre.y + dy * t };
}

/** Whether `a` lies entirely left of or entirely right of `b`, touching allowed. */
function separatedX(a: Rect, b: Rect): boolean {
  return a.x + a.width <= b.x || b.x + b.width <= a.x;
}

/** Whether `a` lies entirely above or entirely below `b`, touching allowed. */
function separatedY(a: Rect, b: Rect): boolean {
  return a.y + a.height <= b.y || b.y + b.height <= a.y;
}

/**
 * Whether two boxes have a route at all.
 *
 * Two boxes have one when they share no area and are separated on at least one axis. The second
 * condition is what the first alone misses: a zero-size box inside another box shares no area but
 * is separated on neither axis.
 */
function routable(from: Rect, to: Rect): boolean {
  return !overlaps(from, to) && (separatedX(from, to) || separatedY(from, to));
}

/**
 * The straight route between two boxes: a segment from each box's boundary to the other's.
 *
 * Each end sits where the centre-to-centre line leaves its own box. For boxes that touch along an
 * edge the two ends coincide, which is a zero-length route rather than NaN. `undefined` when the
 * boxes overlap or one sits inside the other.
 */
export function straightRoute(from: Rect, to: Rect): readonly [Point, Point] | undefined {
  if (!routable(from, to)) return undefined;
  return [exitPoint(from, centreOf(to)), exitPoint(to, centreOf(from))];
}

/**
 * Whether two points are the same point.
 *
 * Exact equality is what the route needs: a duplicate is only a duplicate when it is bit-identical,
 * and a near-duplicate is a real (if short) segment.
 */
function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Drops interior points that repeat a neighbour, and keeps both ends.
 *
 * An interior point is dropped when it equals the point before it or the final point. The first
 * and last points are always kept, so two coincident ends come back as two points.
 */
function withoutRepeats(points: readonly Point[]): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return [];
  const kept: Point[] = [first];
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    if (point === undefined) continue;
    const previous = kept[kept.length - 1];
    if (previous !== undefined && samePoint(point, previous)) continue;
    if (samePoint(point, last)) continue;
    kept.push(point);
  }
  kept.push(last);
  return kept;
}

/**
 * The orthogonal route between two boxes: at most four points, every segment axis-parallel.
 *
 * The route runs along one axis. Its ends are the edge midpoints that face the other box. Two
 * midpoints, one on each side of the gap between the boxes, join them through a perpendicular
 * segment. When the boxes are separated on both axes, the axis with the larger centre-to-centre
 * distance wins, and a tie goes to the horizontal axis. `undefined` under the same conditions as
 * {@link straightRoute}.
 */
export function elbowRoute(from: Rect, to: Rect): readonly Point[] | undefined {
  if (!routable(from, to)) return undefined;
  const sepX = separatedX(from, to);
  const sepY = separatedY(from, to);
  const cf = centreOf(from);
  const ct = centreOf(to);
  const horizontal = sepX && (!sepY || Math.abs(ct.x - cf.x) >= Math.abs(ct.y - cf.y));

  if (horizontal) {
    // From lies left of To, or right of it. The facing edges are the two that point at each other.
    const rightward = from.x + from.width <= to.x;
    const start: Point = { x: rightward ? from.x + from.width : from.x, y: cf.y };
    const end: Point = { x: rightward ? to.x : to.x + to.width, y: ct.y };
    const midX = (start.x + end.x) / 2;
    return withoutRepeats([start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]);
  }

  // Vertical: From lies above To, or below it.
  const downward = from.y + from.height <= to.y;
  const start: Point = { x: cf.x, y: downward ? from.y + from.height : from.y };
  const end: Point = { x: ct.x, y: downward ? to.y : to.y + to.height };
  const midY = (start.y + end.y) / 2;
  return withoutRepeats([start, { x: start.x, y: midY }, { x: end.x, y: midY }, end]);
}

/**
 * The route for a connector's routing, from its two endpoint boxes.
 *
 * `undefined` when the routing has no route for these boxes (overlap, or containment), and also
 * when either box has no usable extent, so a non-finite endpoint never produces a route with NaN
 * in it. The caller treats `undefined` as "do not draw".
 */
export function connectorRoute(routing: ConnectorRouting, from: Rect, to: Rect): readonly Point[] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  return routing === "straight" ? straightRoute(from, to) : elbowRoute(from, to);
}

/**
 * The box a connector paints in: the route's bounding box, grown on every side.
 *
 * Grown by {@link CONNECTOR_REACH_FACTOR} stroke widths, which covers the stroke and the
 * arrowheads. The result has positive area whenever the stroke width is positive, even for a
 * one-point route, so the element stays hit-testable. Callers pass at least one point; with none
 * the result is an empty box at the origin.
 */
export function connectorBounds(points: readonly Point[], strokeWidth: number): Rect {
  const first = points[0];
  if (first === undefined) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = first.x;
  let minY = first.y;
  let maxX = first.x;
  let maxY = first.y;
  for (const point of points) {
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  const reach = CONNECTOR_REACH_FACTOR * strokeWidth;
  return {
    x: minX - reach,
    y: minY - reach,
    width: maxX - minX + reach * 2,
    height: maxY - minY + reach * 2,
  };
}

/**
 * How far past its stroke's edge a pointer still counts as being on a connector, in world units.
 *
 * A thin line is hard to press, so the hit area is the stroke plus this margin on each side. It is
 * a fixed world distance, not a multiple of the stroke width, so a thick connector gets no larger
 * target than a thin one.
 */
export const CONNECTOR_HIT_SLOP = 4;

/** The distance from a point to the segment between `a` and `b`. */
function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  let t = 0;
  if (lengthSquared > 0) {
    t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

/**
 * Whether a world point is on a connector's line: within half its stroke plus {@link CONNECTOR_HIT_SLOP}
 * of some segment of its route.
 *
 * The test is against the route, not the box the route paints in, so the empty margin of that box is
 * not part of the connector. `false` for an unusable stroke width or a non-finite point.
 */
export function connectorHit(route: readonly Point[], strokeWidth: number, point: Point): boolean {
  if (!isUsableStroke(strokeWidth) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const reach = strokeWidth / 2 + CONNECTOR_HIT_SLOP;
  const first = route[0];
  if (first === undefined) return false;
  if (route.length === 1) return Math.hypot(point.x - first.x, point.y - first.y) <= reach;
  for (let index = 0; index + 1 < route.length; index += 1) {
    const a = route[index];
    const b = route[index + 1];
    if (a !== undefined && b !== undefined && distanceToSegment(point, a, b) <= reach) return true;
  }
  return false;
}

/**
 * One arrowhead, pointing along the segment that ends at `tip`.
 *
 * `behind` is the point on the route just before `tip`, so the arrow points from `behind` to `tip`.
 * The arrow is a triangle: its tip sits on the route end, and its base is `L` back along the
 * direction, `W` either side. `undefined` when there is no direction to point in.
 */
function arrowhead(tip: Point | undefined, behind: Point | undefined, strokeWidth: number): readonly [Point, Point, Point] | undefined {
  if (tip === undefined || behind === undefined) return undefined;
  const dx = tip.x - behind.x;
  const dy = tip.y - behind.y;
  const length = Math.hypot(dx, dy);
  // A zero-length segment has no direction, so it has no arrow.
  if (!(length > 0) || !Number.isFinite(length)) return undefined;
  const ux = dx / length;
  const uy = dy / length;
  const reach = ARROW_LENGTH_FACTOR * strokeWidth;
  const halfWidth = ARROW_HALF_WIDTH_FACTOR * strokeWidth;
  const baseX = tip.x - ux * reach;
  const baseY = tip.y - uy * reach;
  // Perpendicular to the direction, rotated a quarter turn.
  const sideX = -uy * halfWidth;
  const sideY = ux * halfWidth;
  return [
    { x: tip.x, y: tip.y },
    { x: baseX + sideX, y: baseY + sideY },
    { x: baseX - sideX, y: baseY - sideY },
  ];
}

/**
 * The arrowhead triangles a connector's route needs, in world units.
 *
 * `end` is the arrow at the last point, pointing along the final segment. `start` is the arrow at
 * the first point, pointing back along the first segment. `both` is both. An arrow whose segment is
 * zero-length is left out rather than drawn at a guessed angle, which is why a zero-length route
 * has no arrows. `strokeWidth` sizes the arrows, so it is the connector's own width.
 */
export function arrowTriangles(
  points: readonly Point[],
  arrow: ConnectorArrow,
  strokeWidth: number,
): readonly (readonly [Point, Point, Point])[] {
  const triangles: (readonly [Point, Point, Point])[] = [];
  if (arrow === "end" || arrow === "both") {
    const end = arrowhead(points[points.length - 1], points[points.length - 2], strokeWidth);
    if (end !== undefined) triangles.push(end);
  }
  if (arrow === "start" || arrow === "both") {
    const start = arrowhead(points[0], points[1], strokeWidth);
    if (start !== undefined) triangles.push(start);
  }
  return triangles;
}
