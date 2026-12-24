// Connector geometry: how two boxes become a route, how a route becomes the box a connector paints
// in, and how a route's ends become arrowheads. Every function here is pure. Nothing touches the
// DOM or the camera, so the module can be imported and tested in plain Node.
//
// A connector stores its endpoints and its style, never its route. The route is a function of the
// two endpoint boxes and is recomputed each time it is drawn. The box the engine culls, dirties and
// hit-tests by is `bounds`, which the session derives on read from the same function (connector-derive.ts).
//
// The three routings are the three answers a user can ask for. A straight connector runs centre to
// centre and stops where it leaves each box. An elbow connector is orthogonal: each end leaves
// straight out of the side it is anchored to, or of the side that faces the other box when it is unset
// (connector-elbow.ts). It has no legal orthogonal route when the boxes overlap, so it has none at all
// rather than a diagonal fallback. A curved connector is a cubic Bézier between the two ends, sampled
// into a polyline; its bounds are the box of its control polygon, which contains the curve, so culling
// and dirty rects stay exact.
//
// A fourth routing, "elbow-avoid", is the elbow that steps around other elements. It is opt-in per
// connector because its answer depends on more than the two endpoint boxes: the caller passes the
// boxes to avoid. It keeps the plain elbow whenever that route already clears them, searches an
// orthogonal route (connector-avoid.ts) only when it does not, and falls back to the plain elbow when
// the search finds nothing or runs past its budget. The search never leaves the endpoints' region
// ({@link avoidRegion}), so the boxes that can matter are exactly those that touch it.
//
// A connector may carry a label: one line of text centred on the route's midpoint by length. Its box
// is estimated from the character count at a fixed size in world units, never measured, so the box is
// the same on every replica and in plain Node. The paint clips the text to that box.
//
// An end may name where it attaches on its box (an anchor). Anchors are stored as normalised data, so
// they follow a resized box; they never move the box that bounds the connector.
//
// Degenerate input is answered, not thrown on. Two boxes that touch share no area and do have a
// route. A zero-size box that sits inside another one shares no area either, but it has no route,
// because neither box is separated from the other on any axis. Non-finite numbers have no route.
//
// @experimental — may change in any minor release.

import { samePoint } from "@bevelo/runtime/geometry";
import { nearestOnOutline, outlineCrossing } from "./outline";
import type { ConnectorOutline } from "./outline";
import { unionRect } from "./surface";
import type { Point, Rect } from "./surface";
import { outset, rectsIntersect } from "./geometry";
import { orthogonalRoute, polylineCrosses, stubFor } from "./connector-avoid";
import type { Heading, RoutePort } from "./connector-avoid";
import { elbowPath } from "./connector-elbow";
import type { ElbowEnd, ElbowPath } from "./connector-elbow";
import type { CanvasElement } from "./types";

/**
 * How a connector runs between its two boxes. `elbow-avoid` is an elbow that steps around the
 * obstacle boxes its caller passes; with none it is the plain elbow.
 */
export type ConnectorRouting = "straight" | "elbow" | "curved" | "elbow-avoid";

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
  /** A curve's or an elbow's bend: see {@link CanvasConnectorFields.bend}. Other routings ignore it. */
  readonly bend?: Point | undefined;
  /** The edge the start meets, when it is not the box: see {@link endPoint}. */
  readonly fromOutline?: ConnectorOutline | undefined;
  /** The edge the end meets, when it is not the box. */
  readonly toOutline?: ConnectorOutline | undefined;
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
  /**
   * A start that is a point on the canvas instead of an element, in world units. When set, `fromId`
   * is not read and the start sits exactly here; a drag of the connector moves it.
   */
  readonly fromPoint?: Point | undefined;
  /** An end that is a point on the canvas instead of an element: see {@link fromPoint}. */
  readonly toPoint?: Point | undefined;
  /** Where the connector attaches to `fromId`. Unset leaves that end to the routing. */
  readonly fromAnchor?: ConnectorAnchor | undefined;
  /** Where the connector attaches to `toId`. Unset leaves that end to the routing. */
  readonly toAnchor?: ConnectorAnchor | undefined;
  /** One line of text drawn on the route's midpoint. Unset, empty or blank draws no label. */
  readonly label?: string | undefined;
  /**
   * How far a curved connector's middle is pulled from where the routing puts it, in world units.
   * The curve passes through its unbent middle plus this offset, so the offset moves with the boxes.
   * An elbow connector moves one segment by the offset's part along {@link ConnectorGeometry.bendAxis}.
   * Unset or non-finite is no bend; other routings ignore it.
   */
  readonly bend?: Point | undefined;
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
const NAMED_ANCHORS: ReadonlySet<string> = /* @__PURE__ */ new Set(["centre", "nw", "n", "ne", "e", "se", "s", "sw", "w"]);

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
  return rectsIntersect(a, b);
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

/**
 * Where a connector end sits on an element, given the element's box and, when its edge is not the box,
 * its outline.
 *
 * Without an outline this is {@link exitPoint}. With one, every end lands on the outline: an unset end
 * where the line from the centre toward `toward` leaves it, a named side or corner where the line from
 * the centre to that point of the box leaves it, and a point anchor on the outline point nearest it. The
 * centre stays the centre. A line that misses the outline falls back to the box.
 */
export function endPoint(
  box: Rect,
  outline: ConnectorOutline | undefined,
  toward: Point,
  anchor?: ConnectorAnchor | undefined,
): Point {
  if (outline === undefined) return exitPoint(box, toward, anchor);
  const attached = validAnchor(anchor);
  const centre = centreOf(box);
  if (attached === "centre") return centre;
  if (attached !== undefined && typeof attached !== "string") return nearestOnOutline(outline, anchorPoint(box, attached));
  const through = attached === undefined ? toward : anchorPoint(box, attached);
  return outlineCrossing(outline, centre, through, true) ?? exitPoint(box, toward, anchor);
}

/** The four side ports of an element, on its outline when it has one, the points an end snaps to. */
export function sidePorts(
  box: Rect,
  outline: ConnectorOutline | undefined,
): readonly { readonly anchor: "n" | "e" | "s" | "w"; readonly point: Point }[] {
  return (["n", "e", "s", "w"] as const).map((anchor) => ({ anchor, point: endPoint(box, outline, centreOf(box), anchor) }));
}

/**
 * An elbow route with each end carried back along its last leg onto the outline it starts or ends at.
 * The leg stays on its axis, so the route stays orthogonal. An end whose leg misses the outline stays.
 */
function landElbow(route: readonly Point[], anchors: ConnectorAnchors | undefined): readonly Point[] {
  if (route.length < 2 || (anchors?.fromOutline === undefined && anchors?.toOutline === undefined)) return route;
  const landed = [...route];
  const land = (outline: ConnectorOutline | undefined, end: number, next: number) => {
    if (outline === undefined) return;
    const tip = landed[end]!;
    const neighbour = landed[next]!;
    const inward = { x: 2 * tip.x - neighbour.x, y: 2 * tip.y - neighbour.y };
    const hit = outlineCrossing(outline, tip, inward);
    if (hit !== undefined) landed[end] = hit;
  };
  land(anchors.fromOutline, 0, 1);
  land(anchors.toOutline, landed.length - 1, landed.length - 2);
  return landed;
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
  const start = endPoint(from, anchors?.fromOutline, centreOf(to), anchors?.from);
  const end = endPoint(to, anchors?.toOutline, centreOf(from), anchors?.to);
  if (!allFinite([start, end])) return undefined;
  return [start, end];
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

/** The bend an elbow or curve takes, or none when it is unset or not finite. */
function bendOf(anchors: ConnectorAnchors | undefined): Point {
  return anchors?.bend !== undefined && allFinite([anchors.bend]) ? anchors.bend : { x: 0, y: 0 };
}

/** The side of a box that faces another, along the axis whose centres are further apart. */
function facingSide(box: Rect, other: Rect): Heading {
  const from = centreOf(box);
  const to = centreOf(other);
  const horizontal =
    separatedX(box, other) && (!separatedY(box, other) || Math.abs(to.x - from.x) >= Math.abs(to.y - from.y));
  if (horizontal) return box.x + box.width <= other.x ? "e" : "w";
  return box.y + box.height <= other.y ? "s" : "n";
}

/**
 * Where an elbow leaves a box, and through which side. An unset end is the middle of `facing`, the side
 * toward the other box. An anchor that lies as near several sides takes the facing one, then one that
 * does not face away.
 */
function elbowEnd(box: Rect, facing: Heading, anchor: ConnectorAnchor | undefined): ElbowEnd {
  const attached = validAnchor(anchor);
  if (attached === undefined) return { box, point: anchorPoint(box, facing), heading: facing };
  const sides = portHeadings(box, attached);
  const heading = sides.includes(facing) ? facing : (sides.find((side) => side !== OPPOSITE[facing]) ?? sides[0] ?? facing);
  return { box, point: anchorPoint(box, attached), heading };
}

const OPPOSITE: Readonly<Record<Heading, Heading>> = { e: "w", w: "e", n: "s", s: "n" };

/** The path an elbow takes between two boxes, or `undefined` when they have no route. */
function elbowBetween(from: Rect, to: Rect, anchors: ConnectorAnchors | undefined): ElbowPath | undefined {
  if (!routable(from, to)) return undefined;
  const facing = facingSide(from, to);
  const path = elbowPath(elbowEnd(from, facing, anchors?.from), elbowEnd(to, OPPOSITE[facing], anchors?.to), bendOf(anchors));
  if (path === undefined || !allFinite(path.points)) return undefined;
  return { points: withoutRepeats(path.points), bendAxis: path.bendAxis };
}

/**
 * The orthogonal route between two boxes: at most six points, every segment axis-parallel.
 *
 * Each end leaves its box straight out of the side it is anchored to, and the route passes through
 * neither box: facing sides join through the middle of the gap, perpendicular sides through one corner,
 * equal sides in a U-turn, and sides facing away around the boxes. An unset end is the edge midpoint that
 * faces the other box, along the axis with the larger centre-to-centre distance when the boxes are
 * separated on both; a tie goes to the horizontal axis. A bend moves one segment and may take it through
 * a box. `undefined` under the same conditions as {@link straightRoute}, and when a point is not finite.
 */
export function elbowRoute(from: Rect, to: Rect, anchors?: ConnectorAnchors): readonly Point[] | undefined {
  return elbowBetween(from, to, anchors)?.points;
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
  const start = endPoint(from, anchors?.fromOutline, centreOf(to), anchors?.from);
  const end = endPoint(to, anchors?.toOutline, centreOf(from), anchors?.to);
  if (!allFinite([start, end])) return undefined;
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  if (!Number.isFinite(chord)) return undefined;
  if (chord === 0) return [start, start, end, end];
  const along = { x: (end.x - start.x) / chord, y: (end.y - start.y) / chord };
  const outOfFrom = outwardOf(anchors?.from) ?? along;
  const outOfTo = outwardOf(anchors?.to) ?? { x: -along.x, y: -along.y };
  const handle = CURVE_HANDLE_RATIO * chord;
  // A cubic's middle is (P0 + 3·C1 + 3·C2 + P3) / 8, so moving both handles by 4/3 of the bend
  // moves the middle by exactly the bend and keeps the directions the ends leave in.
  const bend = bendOf(anchors);
  const pull = { x: (bend.x * 4) / 3, y: (bend.y * 4) / 3 };
  const controls = [
    start,
    { x: start.x + outOfFrom.x * handle + pull.x, y: start.y + outOfFrom.y * handle + pull.y },
    { x: end.x + outOfTo.x * handle + pull.x, y: end.y + outOfTo.y * handle + pull.y },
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
  obstacles?: readonly Rect[],
): readonly Point[] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  switch (routing) {
    case "straight":
      return straightRoute(from, to, anchors);
    case "elbow": {
      const route = elbowRoute(from, to, anchors);
      return route === undefined ? undefined : landElbow(route, anchors);
    }
    case "elbow-avoid": {
      const route = elbowAvoidRoute(from, to, obstacles ?? [], anchors);
      return route === undefined ? undefined : landElbow(route, anchors);
    }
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
  obstacles?: readonly Rect[],
): readonly Point[] | undefined {
  if (!isUsableBox(from) || !isUsableBox(to)) return undefined;
  const points: readonly Point[] | undefined =
    routing === "curved" ? curvedControls(from, to, anchors) : connectorRoute(routing, from, to, anchors, obstacles);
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

/** Whether `point` lies past `end`, on the far side from `inner`, along the segment between them. */
function beyondEnd(point: Point, end: Point | undefined, inner: Point | undefined): boolean {
  if (end === undefined || inner === undefined) return false;
  return (point.x - end.x) * (end.x - inner.x) + (point.y - end.y) * (end.y - inner.y) > 0;
}

/**
 * Whether a world point is on a connector's line: within half its stroke plus `slop` (by default
 * {@link CONNECTOR_HIT_SLOP}) of some segment of its route.
 *
 * The test is against the route, not the box the route paints in, so the empty margin of that box is
 * not part of the connector. A curved route is a polyline, so this measures to its sampled chords; the
 * chords lie on the curve within the sampling error, which the tests bound. `false` for an unusable stroke
 * width or a non-finite point.
 */
export function connectorHit(route: readonly Point[], strokeWidth: number, point: Point, slop = CONNECTOR_HIT_SLOP): boolean {
  if (!isUsableStroke(strokeWidth) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const reach = strokeWidth / 2 + slop;
  const first = route[0];
  if (first === undefined) return false;
  if (route.length === 1) return Math.hypot(point.x - first.x, point.y - first.y) <= reach;
  let nearest = Number.POSITIVE_INFINITY;
  let at = -1;
  for (let index = 0; index + 1 < route.length; index += 1) {
    const a = route[index];
    const b = route[index + 1];
    const distance = a === undefined || b === undefined ? nearest : distanceToSegment(point, a, b);
    if (distance < nearest) [nearest, at] = [distance, index];
  }
  if (nearest > reach) return false;
  // Past the end of its nearest segment, the line reaches only its stroke: the press is on the joined element.
  const cut = (tip: Point | undefined, inner: Point | undefined, segment: number): boolean =>
    at === segment && tip !== undefined && beyondEnd(point, tip, inner) && Math.hypot(point.x - tip.x, point.y - tip.y) > strokeWidth / 2;
  return !cut(first, route[1], 0) && !cut(route[route.length - 1], route[route.length - 2], route.length - 2);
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

/**
 * How far the region an avoiding elbow searches reaches past its two endpoint boxes, in world units.
 *
 * The route never leaves the region, so this is also how far around an obstacle it may detour.
 */
export const ELBOW_AVOID_MARGIN = 80;

/** The gap an avoiding elbow keeps from every box it passes, its own two included, in world units. */
export const ELBOW_AVOID_CLEARANCE = 12;

/**
 * The cost of one bend, in world units of length.
 *
 * A route takes an extra bend only to save more length than this, so short detours stay as simple
 * as the obstacles allow.
 */
export const ELBOW_AVOID_BEND_COST = 40;

/** The most obstacles an avoiding elbow routes around. Past it the plain elbow is drawn. */
export const ELBOW_AVOID_MAX_OBSTACLES = 32;

/**
 * The most search states an avoiding elbow expands. Past it the plain elbow is drawn.
 *
 * With {@link ELBOW_AVOID_MAX_OBSTACLES} boxes the grid has at most about 140 lines on each axis, so
 * this bounds a search to a fraction of its states while leaving ordinary layouts far inside it.
 */
export const ELBOW_AVOID_MAX_EXPANSIONS = 20_000;

/** The budgets an avoiding elbow runs under. Each defaults to its exported constant. */
export interface ElbowAvoidBudget {
  readonly maxObstacles?: number;
  readonly maxExpansions?: number;
}

/**
 * The region an avoiding elbow between two boxes searches: their union grown by {@link ELBOW_AVOID_MARGIN}.
 *
 * Every box that touches this region is an obstacle the route must consider, and no other box can be
 * crossed, because the route stays inside it. A caller that lists obstacles lists them over this box.
 */
export function avoidRegion(from: Rect, to: Rect): Rect {
  const left = Math.min(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const right = Math.max(from.x + from.width, to.x + to.width);
  const bottom = Math.max(from.y + from.height, to.y + to.height);
  return outset({ x: left, y: top, width: right - left, height: bottom - top }, ELBOW_AVOID_MARGIN);
}

/**
 * The obstacles an avoiding elbow between two boxes routes around, from any list of boxes.
 *
 * A box counts when it is usable, has area inside the region, and shares no area with either endpoint
 * box. A box that overlaps an endpoint (a frame around it, a shape stacked on it) cannot be avoided by
 * a route that starts inside it, so it is ignored rather than making every route fail.
 */
export function avoidObstacles(from: Rect, to: Rect, boxes: readonly Rect[]): Rect[] {
  const region = avoidRegion(from, to);
  return boxes.filter(
    (box) => isUsableBox(box) && rectsIntersect(box, region) && !overlaps(box, from) && !overlaps(box, to),
  );
}

/** The headings an end may leave its box along: an edge's own, a corner's two, or the sides nearest an inner point. */
function portHeadings(box: Rect, anchor: ConnectorAnchor): Heading[] {
  if (typeof anchor === "string") {
    switch (anchor) {
      case "n":
      case "e":
      case "s":
      case "w":
        return [anchor];
      case "ne":
        return ["n", "e"];
      case "nw":
        return ["n", "w"];
      case "se":
        return ["s", "e"];
      case "sw":
        return ["s", "w"];
      default:
        return ["e", "s", "w", "n"];
    }
  }
  const u = box.width > 0 ? clamp01(anchor.x) : 0.5;
  const v = box.height > 0 ? clamp01(anchor.y) : 0.5;
  const distance: Record<Heading, number> = { e: 1 - u, s: 1 - v, w: u, n: v };
  const nearest = Math.min(distance.e, distance.s, distance.w, distance.n);
  return (["e", "s", "w", "n"] as const).filter((heading) => distance[heading] === nearest);
}

/** The ports an end can use: its anchor's, or every edge midpoint when it is unset. */
function portsOf(box: Rect, anchor: ConnectorAnchor | undefined, own: number): RoutePort[] {
  const attached = validAnchor(anchor);
  const choices: [Point, Heading][] =
    attached === undefined
      ? (["e", "s", "w", "n"] as const).map((side) => [anchorPoint(box, side), side])
      : portHeadings(box, attached).map((heading) => [anchorPoint(box, attached), heading]);
  return choices.map(([point, heading]) => ({ point, heading, stub: stubFor(box, point, heading, ELBOW_AVOID_CLEARANCE), own }));
}

/**
 * The elbow route between two boxes that steps around `obstacles`.
 *
 * The obstacles are first narrowed by {@link avoidObstacles}. When the plain {@link elbowRoute} crosses
 * none of them, it is the answer, unchanged. Otherwise an orthogonal route is searched inside
 * {@link avoidRegion}, keeping {@link ELBOW_AVOID_CLEARANCE} from every box and paying
 * {@link ELBOW_AVOID_BEND_COST} per bend; an unset end may leave through any edge midpoint, an anchored
 * end leaves from its anchor. The plain elbow comes back when there are more obstacles than the
 * budget allows, when the search runs out of budget, or when no route exists. `undefined` exactly when
 * {@link elbowRoute} is.
 */
export function elbowAvoidRoute(
  from: Rect,
  to: Rect,
  obstacles: readonly Rect[],
  anchors?: ConnectorAnchors,
  budget?: ElbowAvoidBudget,
): readonly Point[] | undefined {
  const plain = elbowRoute(from, to, anchors);
  if (plain === undefined) return undefined;
  const relevant = avoidObstacles(from, to, obstacles);
  if (!relevant.some((box) => polylineCrosses(plain, box))) return plain;
  if (relevant.length > (budget?.maxObstacles ?? ELBOW_AVOID_MAX_OBSTACLES)) return plain;
  const blocked = [from, to, ...relevant].map((box) => outset(box, ELBOW_AVOID_CLEARANCE));
  const found = orthogonalRoute({
    area: avoidRegion(from, to),
    blocked,
    starts: portsOf(from, anchors?.from, 0),
    ends: portsOf(to, anchors?.to, 1),
    bendCost: ELBOW_AVOID_BEND_COST,
    maxExpansions: budget?.maxExpansions ?? ELBOW_AVOID_MAX_EXPANSIONS,
  });
  if (found === undefined || !allFinite(found)) return plain;
  return found;
}

/** A label's font size, in world units. The label scales with the camera like the line it sits on. */
export const CONNECTOR_LABEL_FONT_SIZE = 12;

/**
 * The width a label's box allows per character, in multiples of the font size.
 *
 * The box is estimated, not measured, so every replica derives the same bounds without a text
 * engine. 0.62 em covers the average glyph of a proportional sans-serif face; a run of wide glyphs
 * can exceed it, and the paint clips the text to the box rather than spilling past the bounds.
 */
export const CONNECTOR_LABEL_CHAR_WIDTH = 0.62;

/** The space between a label's text and the edge of its background, in world units. */
export const CONNECTOR_LABEL_PADDING_X = 6;
export const CONNECTOR_LABEL_PADDING_Y = 3;

/** The longest label the box is sized for, in characters. Longer text is clipped. */
export const CONNECTOR_LABEL_MAX_CHARS = 120;

/**
 * The point halfway along a route, measured by length.
 *
 * A zero-length route answers its first point; an empty one answers `undefined`.
 */
export function routeMidpoint(route: readonly Point[]): Point | undefined {
  const first = route[0];
  if (first === undefined) return undefined;
  let total = 0;
  for (let index = 0; index + 1 < route.length; index += 1) {
    const a = route[index]!;
    const b = route[index + 1]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  if (!(total > 0) || !Number.isFinite(total)) return first;
  let remaining = total / 2;
  for (let index = 0; index + 1 < route.length; index += 1) {
    const a = route[index]!;
    const b = route[index + 1]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && remaining <= length) {
      const t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= length;
  }
  return route[route.length - 1];
}

/** The text a label draws: the stored value when it is a string with something to show, else `undefined`. */
export function labelText(label: unknown): string | undefined {
  if (typeof label !== "string" || label.trim() === "") return undefined;
  return label;
}

/**
 * The box a connector's label paints in, background included, centred on the route's midpoint.
 *
 * `undefined` when there is no label to draw or no route to put it on. The size depends only on the
 * label's character count (code points, up to {@link CONNECTOR_LABEL_MAX_CHARS}), so it is the same
 * on every replica.
 */
export function connectorLabelBox(route: readonly Point[] | undefined, label: unknown): Rect | undefined {
  const text = labelText(label);
  if (text === undefined || route === undefined) return undefined;
  const centre = routeMidpoint(route);
  if (centre === undefined || !Number.isFinite(centre.x) || !Number.isFinite(centre.y)) return undefined;
  const characters = Math.min([...text].length, CONNECTOR_LABEL_MAX_CHARS);
  const width = characters * CONNECTOR_LABEL_CHAR_WIDTH * CONNECTOR_LABEL_FONT_SIZE + CONNECTOR_LABEL_PADDING_X * 2;
  const height = CONNECTOR_LABEL_FONT_SIZE * 1.3 + CONNECTOR_LABEL_PADDING_Y * 2;
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
}

/** Whether a world point lies on a label's box, edges included. */
export function labelHit(box: Rect | undefined, point: Point): boolean {
  return (
    box !== undefined &&
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

/** Everything a connector paints, solved from its fields and the boxes around it. */
export interface ConnectorGeometry {
  /** The polyline the line is drawn, hit and arrowed along. */
  readonly route: readonly Point[];
  /** The label's box, or `undefined` with no label. */
  readonly labelBox: Rect | undefined;
  /** The box the connector paints in: the route's reach, the arrowheads and the label. */
  readonly bounds: Rect;
  /** The axis an elbow's bend moves a segment along, for a handle that drags it. Set for `elbow` only. */
  readonly bendAxis?: "x" | "y" | undefined;
}

/**
 * A connector's route, label box and painted bounds, from its authored fields and its endpoint boxes.
 *
 * `obstacles` matters only to `elbow-avoid`. `undefined` when the routing has no route for these
 * boxes, the stroke is unusable, or a point is not finite; the caller then draws nothing.
 */
export function connectorGeometry(
  connector: Pick<CanvasConnectorFields, "routing" | "strokeWidth" | "fromAnchor" | "toAnchor" | "label" | "bend">,
  from: Rect,
  to: Rect,
  obstacles?: readonly Rect[],
  outlines?: { readonly from?: ConnectorOutline | undefined; readonly to?: ConnectorOutline | undefined },
): ConnectorGeometry | undefined {
  if (!isUsableStroke(connector.strokeWidth)) return undefined;
  const anchors = {
    from: connector.fromAnchor,
    to: connector.toAnchor,
    bend: connector.bend,
    fromOutline: outlines?.from,
    toOutline: outlines?.to,
  };
  const elbow =
    connector.routing === "elbow" && isUsableBox(from) && isUsableBox(to) ? elbowBetween(from, to, anchors) : undefined;
  const route =
    elbow === undefined ? connectorRoute(connector.routing, from, to, anchors, obstacles) : landElbow(elbow.points, anchors);
  if (route === undefined || !spanIsFinite(route)) return undefined;
  const extent = connector.routing === "curved" ? connectorExtent("curved", from, to, anchors) : route;
  if (extent === undefined) return undefined;
  const lineBox = connectorBounds(extent, connector.strokeWidth);
  const labelBox = connectorLabelBox(route, connector.label);
  const bounds = labelBox === undefined ? lineBox : unionRect(lineBox, labelBox);
  return elbow === undefined ? { route, labelBox, bounds } : { route, labelBox, bounds, bendAxis: elbow.bendAxis };
}

/** The anchors a connector end snaps to while it is drawn: the four corners and four edge midpoints. */
export const CONNECTOR_PORTS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;

/** One of {@link CONNECTOR_PORTS}. */
export type ConnectorPort = (typeof CONNECTOR_PORTS)[number];

/** A port a point snapped to: the anchor, its world point, and how far the point was from it. */
export interface PortSnap {
  readonly anchor: ConnectorPort;
  readonly point: Point;
  readonly distance: number;
}

/**
 * The port of a box nearest a point, when it is within `threshold` world units.
 *
 * Ties go to the earlier port in {@link CONNECTOR_PORTS}. The centre is not a port, and a point at
 * least as near the centre as to every port snaps to none: a release in the middle of a shape, even a
 * small one, keeps the end unset, so the routing still places it.
 */
export function nearestPort(box: Rect, point: Point, threshold: number): PortSnap | undefined {
  if (!isUsableBox(box) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined;
  const centre = centreOf(box);
  const toCentre = Math.hypot(centre.x - point.x, centre.y - point.y);
  let best: PortSnap | undefined;
  for (const anchor of CONNECTOR_PORTS) {
    const at = anchorPoint(box, anchor);
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (distance > threshold || distance >= toCentre) continue;
    if (best === undefined || distance < best.distance) best = { anchor, point: at, distance };
  }
  return best;
}

/** Whether a value is a usable free end: a point with finite coordinates. */
export function isFreeEnd(value: unknown): value is Point {
  return (
    typeof value === "object" &&
    value !== null &&
    Number.isFinite((value as Point).x) &&
    Number.isFinite((value as Point).y)
  );
}

/** The box a free end is routed as: the point itself, with no extent. */
export function freeEndBox(point: Point): Rect {
  return { x: point.x, y: point.y, width: 0, height: 0 };
}
