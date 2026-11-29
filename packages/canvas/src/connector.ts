// Connector geometry: how two boxes become a route, how a route becomes the box a connector paints
// in, and how a route's ends become arrowheads. Every function here is pure. Nothing touches the
// DOM or the camera, so the module can be imported and tested in plain Node.
//
// A connector stores its endpoints and its style, never its route. The route is a function of the
// two endpoint boxes and is recomputed each time it is drawn. The box the engine culls, dirties and
// hit-tests by is `bounds`, which the session derives on read from the same function (connector-derive.ts).
//
// The three routings are the three answers a user can ask for. A straight connector runs centre to
// centre and stops where it leaves each box. An elbow connector is orthogonal: it leaves and enters
// through the edge midpoints that face the other box, and it has no legal orthogonal route when the
// boxes overlap, so it has none at all rather than a diagonal fallback. A curved connector is a cubic
// Bézier between the two ends, sampled into a polyline; its bounds are the box of its control polygon,
// which contains the curve, so culling and dirty rects stay exact.
//
// An end may name where it attaches on its box (an anchor). Anchors are stored as normalised data, so
// they follow a resized box; they never move the box that bounds the connector.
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
export type ConnectorRouting = "straight" | "elbow" | "curved";

/** Which ends of a connector carry an arrowhead. `end` is the one at `toId`. */
export type ConnectorArrow = "none" | "end" | "start" | "both";

/**
 * Where on its box a connector end attaches.
 *
 * A name is a point on the box's own frame: a corner, an edge midpoint, or the centre. An object is a
 * point in normalised box coordinates, 0 at the left or top edge and 1 at the right or bottom edge; a
 * coordinate outside that range is clamped into the box. Both forms move with the box, so a resized box
 * keeps its attachment. A non-finite object coordinate is treated as unset.
 */
export type ConnectorAnchor =
  | "centre"
  | "nw"
  | "n"
  | "ne"
  | "e"
  | "se"
  | "s"
  | "sw"
  | "w"
  | { readonly x: number; readonly y: number };

/** The attachment of each end of a connector. An unset end is placed by the routing. */
export interface ConnectorAnchors {
  readonly from?: ConnectorAnchor | undefined;
  readonly to?: ConnectorAnchor | undefined;
}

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
  /** Where the connector attaches to `fromId`. Unset leaves that end to the routing. */
  readonly fromAnchor?: ConnectorAnchor | undefined;
  /** Where the connector attaches to `toId`. Unset leaves that end to the routing. */
  readonly toAnchor?: ConnectorAnchor | undefined;
}

/**
 * Whether an element is a connector.
 *
 * One definition per host. The host passes it to `createCanvasSession`, which uses it for hit testing,
 * traits and derived connector bounds, so they never disagree about which elements are connectors. A connector is never a valid endpoint.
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

/**
 * How far a curve's handle reaches, as a fraction of the chord between its two ends.
 *
 * The handle is the control-point distance along the end's direction. A fifth of the chord gives a
 * gentle bow; 0.4 is the value the curved routing settles on.
 */
export const CURVE_HANDLE_RATIO = 0.4;

/**
 * The longest step between two sampled points of a curve, in world units.
 *
 * The step is a bound, not an average: each sampled chord is at most this long, because a cubic's
 * speed is at most three times its longest control leg (see {@link curvedRoute}). It holds for curves
 * short enough that the segment count is not capped; longer ones are sampled at {@link CURVE_MAX_SEGMENTS}.
 */
export const CURVE_STEP_WORLD = 4;

/** The fewest segments a sampled curve has, so a short curve still bends in its drawing. */
export const CURVE_MIN_SEGMENTS = 8;

/** The most segments a sampled curve has. A curve longer than this many steps is sampled coarser than {@link CURVE_STEP_WORLD}. */
export const CURVE_MAX_SEGMENTS = 256;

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

/** The names an anchor may take. Anything else is an unset anchor. */
const NAMED_ANCHORS: ReadonlySet<string> = new Set(["centre", "nw", "n", "ne", "e", "se", "s", "sw", "w"]);

/**
 * The anchor when the functions below can place it, or `undefined` for an unset or unusable one.
 *
 * An unknown name and an object with a non-finite coordinate are both unset, so a stored value that
 * this code cannot read leaves its end to the routing rather than producing a NaN point. The same goes
 * for a stored `null` or any other non-anchor: `document.set` accepts `unknown` and stored data crosses
 * the boundary as JSON, so a `null` anchor is possible and must not throw.
 */
function validAnchor(anchor: ConnectorAnchor | undefined | null): ConnectorAnchor | undefined {
  if (anchor === undefined || anchor === null) return undefined;
  if (typeof anchor === "string") return NAMED_ANCHORS.has(anchor) ? anchor : undefined;
  if (typeof anchor !== "object") return undefined;
  return Number.isFinite(anchor.x) && Number.isFinite(anchor.y) ? anchor : undefined;
}

/** A number held to `[0, 1]`. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * The point an anchor names on a box, in world units.
 *
 * A name is one of the box's corners, edge midpoints or its centre. An object is normalised: `{x: 0,
 * y: 0}` is the top-left corner and `{x: 1, y: 1}` the bottom-right, and each coordinate is clamped into
 * the box. A non-finite object coordinate, and an unknown name, answer the centre, which is always on the
 * box. Callers that must tell an unset anchor from a placed one check first; the routes do.
 */
export function anchorPoint(box: Rect, anchor: ConnectorAnchor): Point {
  if (typeof anchor !== "string") {
    if (anchor === null || typeof anchor !== "object" || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
      return centreOf(box);
    }
    return { x: box.x + box.width * clamp01(anchor.x), y: box.y + box.height * clamp01(anchor.y) };
  }
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const middleX = box.x + box.width / 2;
  const middleY = box.y + box.height / 2;
  switch (anchor) {
    case "nw":
      return { x: left, y: top };
    case "n":
      return { x: middleX, y: top };
    case "ne":
      return { x: right, y: top };
    case "e":
      return { x: right, y: middleY };
    case "se":
      return { x: right, y: bottom };
    case "s":
      return { x: middleX, y: bottom };
    case "sw":
      return { x: left, y: bottom };
    case "w":
      return { x: left, y: middleY };
    default:
      return centreOf(box);
  }
}

/** Whether two boxes share a region of positive area. */
export function overlaps(a: Rect, b: Rect): boolean {
  return intersectRects(a, b) !== undefined;
}

/**
 * The point where a ray from a box's centre leaves the box, or the anchor a connector end names.
 *
 * With no `anchor`, the ray runs from the centre toward `toward`. Whether `toward` lies inside the box
 * does not matter: the answer is always on the boundary. When `toward` is the centre there is no
 * direction, so the centre comes back. A zero-size box has its centre as its only point, so it gives the
 * centre too. With a usable `anchor`, the anchor's point comes back and `toward` is not read.
 *
 * The ray's arithmetic can overflow when the centres are further apart than the largest finite number.
 * The answer is then not finite, and the routes refuse it; this function does not hide that.
 */
export function exitPoint(box: Rect, toward: Point, anchor?: ConnectorAnchor | undefined): Point {
  const attached = validAnchor(anchor);
  if (attached !== undefined) return anchorPoint(box, attached);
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

/** Whether every point has finite coordinates. */
function allFinite(points: readonly Point[]): boolean {
  return points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
}

/**
 * Whether the distance from the smallest to the largest coordinate is finite on both axes.
 *
 * Two points can each be finite and still be too far apart for the box that wraps them to have a finite
 * width. The box is grown by the stroke later, so a route that spans more than the largest finite number
 * has no box to store, and it is refused here rather than stored as Infinity.
 */
function spanIsFinite(points: readonly Point[]): boolean {
  const first = points[0];
  if (first === undefined) return true;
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
  return Number.isFinite(maxX - minX) && Number.isFinite(maxY - minY);
}

/**
 * The straight route between two boxes: a segment from each end to the other's.
 *
 * An unset end sits where the centre-to-centre line leaves its own box; an anchored end sits on its
 * anchor. For boxes that touch along an edge the two ends coincide, which is a zero-length route rather
 * than NaN. `undefined` when the boxes overlap, one sits inside the other, or a point is not finite.
 */
export function straightRoute(from: Rect, to: Rect, anchors?: ConnectorAnchors): readonly [Point, Point] | undefined {
  if (!routable(from, to)) return undefined;
  const start = exitPoint(from, centreOf(to), anchors?.from);
  const end = exitPoint(to, centreOf(from), anchors?.to);
  if (!allFinite([start, end])) return undefined;
  return [start, end];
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

/** The point an anchored end sits on, or `undefined` when the end is unset or unusable. */
function attachedPoint(box: Rect, anchor: ConnectorAnchor | undefined): Point | undefined {
  const attached = validAnchor(anchor);
  return attached === undefined ? undefined : anchorPoint(box, attached);
}

/**
 * The orthogonal route between two boxes: at most four points, every segment axis-parallel.
 *
 * The route runs along one axis, and the axis is set by how the boxes are separated, never by an anchor.
 * An unset end is the edge midpoint that faces the other box, as it always was. Two midpoints, one on
 * each side of the gap between the boxes, join them through a perpendicular segment. An anchored end
 * replaces its midpoint with the anchor; the first and last segments are still axis-parallel, because the
 * route leaves the anchor along the chosen axis. When the boxes are separated on both axes, the axis with
 * the larger centre-to-centre distance wins, and a tie goes to the horizontal axis. `undefined` under the
 * same conditions as {@link straightRoute}, and when a point is not finite.
 */
export function elbowRoute(from: Rect, to: Rect, anchors?: ConnectorAnchors): readonly Point[] | undefined {
  if (!routable(from, to)) return undefined;
  const sepX = separatedX(from, to);
  const sepY = separatedY(from, to);
  const cf = centreOf(from);
  const ct = centreOf(to);
  const horizontal = sepX && (!sepY || Math.abs(ct.x - cf.x) >= Math.abs(ct.y - cf.y));
  const anchoredStart = attachedPoint(from, anchors?.from);
  const anchoredEnd = attachedPoint(to, anchors?.to);

  if (horizontal) {
    // From lies left of To, or right of it. The facing edges are the two that point at each other.
    const rightward = from.x + from.width <= to.x;
    const start: Point = anchoredStart ?? { x: rightward ? from.x + from.width : from.x, y: cf.y };
    const end: Point = anchoredEnd ?? { x: rightward ? to.x : to.x + to.width, y: ct.y };
    const midX = (start.x + end.x) / 2;
    const route = withoutRepeats([start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]);
    return allFinite(route) ? route : undefined;
  }

  // Vertical: From lies above To, or below it.
  const downward = from.y + from.height <= to.y;
  const start: Point = anchoredStart ?? { x: cf.x, y: downward ? from.y + from.height : from.y };
  const end: Point = anchoredEnd ?? { x: ct.x, y: downward ? to.y : to.y + to.height };
  const midY = (start.y + end.y) / 2;
  const route = withoutRepeats([start, { x: start.x, y: midY }, { x: end.x, y: midY }, end]);
  return allFinite(route) ? route : undefined;
}

/**
 * The control points of a curve between two boxes: `[P0, C1, C2, P3]`, a cubic Bézier.
 *
 * `P0` and `P3` are the ends, placed as {@link exitPoint} places them (or on their anchors). Each handle
 * leaves its end along the end's outward direction: an edge or corner anchor points out of its box, and
 * any other end points along the chord, so the curve runs from `P0` toward `P3` and enters `P3` from the
 * far side. The handle is {@link CURVE_HANDLE_RATIO} of the chord long. A zero-length chord gives
 * `[P0, P0, P3, P3]`, which is a point, not a curve. `undefined` under the same conditions as
 * {@link straightRoute}, and when any control point or chord length is not finite.
 */
export function curvedControls(
  from: Rect,
  to: Rect,
  anchors?: ConnectorAnchors,
): readonly [Point, Point, Point, Point] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  if (!routable(from, to)) return undefined;
  const start = exitPoint(from, centreOf(to), anchors?.from);
  const end = exitPoint(to, centreOf(from), anchors?.to);
  if (!allFinite([start, end])) return undefined;
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  if (!Number.isFinite(chord)) return undefined;
  if (chord === 0) return [start, start, end, end];
  const along = { x: (end.x - start.x) / chord, y: (end.y - start.y) / chord };
  const outOfFrom = outwardOf(anchors?.from) ?? along;
  const outOfTo = outwardOf(anchors?.to) ?? { x: -along.x, y: -along.y };
  const handle = CURVE_HANDLE_RATIO * chord;
  const controls = [
    start,
    { x: start.x + outOfFrom.x * handle, y: start.y + outOfFrom.y * handle },
    { x: end.x + outOfTo.x * handle, y: end.y + outOfTo.y * handle },
    end,
  ] as const;
  return allFinite(controls) ? controls : undefined;
}

/** Unit outward directions of the named edges and corners. The corners are normalised to length 1. */
const OUTWARD: Readonly<Partial<Record<string, Point>>> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
  nw: { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  ne: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  se: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  sw: { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
};

/** The outward direction of a named edge or corner anchor, or `undefined` for the rest. */
function outwardOf(anchor: ConnectorAnchor | undefined): Point | undefined {
  const attached = validAnchor(anchor);
  if (typeof attached !== "string") return undefined;
  return OUTWARD[attached];
}

/**
 * The sampled polyline of a curve from its control points, `[P0, C1, C2, P3]`.
 *
 * The curve is sampled at evenly spaced parameters, `N + 1` points in all, with `N` chosen so that no
 * sampled chord is longer than {@link CURVE_STEP_WORLD}. The bound is provable: the curve's speed is
 * `|B'(t)| <= 3M`, where `M` is the longest of the three control legs, since `B'(t)` is a convex
 * combination of those legs scaled by three. So each segment's arc is at most `3M / N`, and `N` is at
 * least `3M / CURVE_STEP_WORLD`. `N` is clamped to `[CURVE_MIN_SEGMENTS, CURVE_MAX_SEGMENTS]`, so a curve
 * longer than `CURVE_MAX_SEGMENTS * CURVE_STEP_WORLD / 3` (341 world units of leg) is sampled coarser than
 * the step; that is a recorded limit, not a claim. The chord-to-curve deviation has no closed-form bound
 * here; it is measured against a dense reference in the tests. The first and last points are exactly `P0`
 * and `P3`. A zero-length curve is `[P0, P3]`, with nothing to sample. `undefined` for any non-finite
 * input or output.
 */
export function curvedRoute(controls: readonly [Point, Point, Point, Point]): readonly Point[] | undefined {
  if (!allFinite(controls)) return undefined;
  const [p0, c1, c2, p3] = controls;
  const chord = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  if (!Number.isFinite(chord)) return undefined;
  if (chord === 0) return [p0, p3];
  const longest = Math.max(
    Math.hypot(c1.x - p0.x, c1.y - p0.y),
    Math.hypot(c2.x - c1.x, c2.y - c1.y),
    Math.hypot(p3.x - c2.x, p3.y - c2.y),
  );
  if (!Number.isFinite(longest)) return undefined;
  const wanted = Math.ceil((3 * longest) / CURVE_STEP_WORLD);
  const segments = Math.min(CURVE_MAX_SEGMENTS, Math.max(CURVE_MIN_SEGMENTS, wanted));
  const points: Point[] = [p0];
  for (let index = 1; index < segments; index += 1) {
    const t = index / segments;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    points.push({
      x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
      y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
    });
  }
  points.push(p3);
  return allFinite(points) ? points : undefined;
}

/**
 * The route for a connector's routing, from its two endpoint boxes.
 *
 * `undefined` when the routing has no route for these boxes (overlap, or containment), and also
 * when either box has no usable extent, or a point of the route is not finite, so a non-finite endpoint
 * never produces a route with NaN in it. The caller treats `undefined` as "do not draw". A curved routing
 * answers its sampled polyline, the same points the curve is drawn, hit-tested and arrowed by.
 */
export function connectorRoute(
  routing: ConnectorRouting,
  from: Rect,
  to: Rect,
  anchors?: ConnectorAnchors,
): readonly Point[] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  switch (routing) {
    case "straight":
      return straightRoute(from, to, anchors);
    case "elbow":
      return elbowRoute(from, to, anchors);
    case "curved": {
      const controls = curvedControls(from, to, anchors);
      return controls === undefined ? undefined : curvedRoute(controls);
    }
    default:
      return undefined;
  }
}

/**
 * The points whose box a connector's bounds cover, for the routing: the route, or the curve's control polygon.
 *
 * A straight or elbow connector's route is its own extent. A curved connector's extent is its control
 * polygon, `[P0, C1, C2, P3]`, because the curve lies inside that polygon's convex hull, so the box of the
 * polygon contains every point of the curve. Sampled points are not used: the extreme of a curve can fall
 * between two samples, outside their box. `undefined` when the boxes have no route, or any point is not
 * finite, or the points span more than the largest finite number; the follower then keeps its placeholder
 * or its old bounds rather than storing an infinite box.
 */
export function connectorExtent(
  routing: ConnectorRouting,
  from: Rect,
  to: Rect,
  anchors?: ConnectorAnchors,
): readonly Point[] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  const points: readonly Point[] | undefined =
    routing === "curved" ? curvedControls(from, to, anchors) : connectorRoute(routing, from, to, anchors);
  if (points === undefined || !allFinite(points) || !spanIsFinite(points)) return undefined;
  return points;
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
 * not part of the connector. A curved route is a polyline, so this measures to its sampled chords; the
 * chords lie on the curve within the sampling error, which the tests bound. `false` for an unusable stroke
 * width or a non-finite point.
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
