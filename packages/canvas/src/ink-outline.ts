// The variable-width ink outline: samples with pressure in, one closed polygon out.
//
// A pen stroke with pressure is not a line of one width, so it cannot be painted with `stroke()`.
// It is painted as a filled shape instead, and this module builds that shape. The steps, in order:
//
// 1. Streamline: each centre point moves only part of the way towards its sample, which irons out the
//    jitter a pointer reports between frames. The last centre point is the last sample, so the stroke
//    still ends where the pointer was released.
// 2. Radius: half the width, thinned or thickened by pressure (0.5 is the nominal width), then
//    narrowed near each end by an ease over the taper length.
// 3. Sides: every centre point is pushed out along its normal by its radius, left and right.
// 4. Caps: a half circle closes each end, so the tips are round at whatever radius they tapered to.
//
// The result is a polygon of straight edges, filled as it is. That is what makes `strokeBounds` exact:
// the box of the vertices is the box of the painted shape, with no curve bulging past a control point.
//
// The function is pure and allocation-only: same samples and options, same polygon. Hosts can cache it.
//
// @experimental — may change in any minor release.

import type { InkPoint } from "./draw";

/** How a pressure stroke turns into an outline. Lengths are world units. */
export interface StrokeOutlineOptions {
  /** The stroke's width at pressure 0.5. */
  readonly size: number;
  /**
   * How much pressure changes the width, 0..1. At 0 the width ignores pressure; at the default 0.6 a
   * full press is 1.6 times the nominal width and no press is 0.4 times it.
   */
  readonly thinning?: number;
  /** How much the centre line lags its samples, 0..1. 0 follows every sample; the default is 0.35. */
  readonly streamline?: number;
  /** The length over which the start narrows to a point. The default is twice the size. */
  readonly taperStart?: number;
  /** The length over which the end narrows to a point. The default is twice the size. */
  readonly taperEnd?: number;
}

/** The outline options a stroke takes beside its width: everything but the size, which the width gives. */
export type InkOutline = Omit<StrokeOutlineOptions, "size">;

/** The pressure a sample without one is drawn at: the nominal width. */
export const DEFAULT_PRESSURE = 0.5;

const DEFAULT_THINNING = 0.6;
const DEFAULT_STREAMLINE = 0.35;
const DEFAULT_TAPER = 2;

/** The thinnest a tip gets, as a share of the nominal radius, so a tapered end still paints a dot. */
const MIN_RADIUS_SHARE = 0.08;

/** Segments in each round cap's half circle. Enough that a 20-unit cap reads as round. */
const CAP_SEGMENTS = 10;

/** Two centre points closer than this are one point: a zero-length segment has no direction. */
const SAME_POINT = 1e-9;

interface Centre {
  readonly x: number;
  readonly y: number;
  readonly pressure: number;
}

/** A number in a range, with NaN taken as the fallback. */
function clampOr(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** The pressure a sample is drawn at: its own when it has a usable one, the nominal pressure otherwise. */
export function pressureOf(point: InkPoint): number {
  return clampOr(point.pressure, 0, 1, DEFAULT_PRESSURE);
}

/** Whether a stroke carries pressure: any sample with a pressure field. Such a stroke is drawn as an outline. */
export function hasPressure(points: readonly InkPoint[]): boolean {
  return points.some((point) => point.pressure !== undefined);
}

/** The streamlined centre line, with non-finite samples skipped and repeated points merged. */
function centreLine(points: readonly InkPoint[], streamline: number): Centre[] {
  const finite = points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const centres: Centre[] = [];
  const follow = 1 - streamline;
  for (let index = 0; index < finite.length; index += 1) {
    const point = finite[index];
    if (point === undefined) continue;
    const previous = centres[centres.length - 1];
    const last = index === finite.length - 1;
    // The last sample is taken as it is: the stroke ends where the pointer let go.
    const x = previous === undefined || last ? point.x : previous.x + (point.x - previous.x) * follow;
    const y = previous === undefined || last ? point.y : previous.y + (point.y - previous.y) * follow;
    const centre = { x, y, pressure: pressureOf(point) };
    if (previous !== undefined && Math.hypot(x - previous.x, y - previous.y) <= SAME_POINT) {
      // A repeat keeps the firmer pressure, so a pause with the pen down does not thin the stroke.
      centres[centres.length - 1] = { ...previous, pressure: Math.max(previous.pressure, centre.pressure) };
      continue;
    }
    centres.push(centre);
  }
  return centres;
}

/** An ease-out from 0 to 1: a taper narrows quickly at the very tip and flattens into the body. */
function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * (2 - clamped);
}

/** Points on a circle from one angle to another, the ends excluded, in the direction of the sweep. */
function arc(cx: number, cy: number, radius: number, from: number, sweep: number, out: { x: number; y: number }[]): void {
  for (let step = 1; step < CAP_SEGMENTS; step += 1) {
    const angle = from + (sweep * step) / CAP_SEGMENTS;
    out.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
}

/** The unit direction from a to b, or `undefined` when they coincide. */
function direction(a: Centre, b: Centre): { x: number; y: number } | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (!(length > SAME_POINT)) return undefined;
  return { x: dx / length, y: dy / length };
}

/**
 * The filled outline of a stroke: a closed polygon, in world units, ready for `moveTo`/`lineTo`/`fill`.
 *
 * Every vertex is finite. No usable sample is an empty polygon; one usable sample (or several on one
 * spot) is a circle of the radius its pressure gives, so a tap paints a dot. A size that is not a
 * positive number is an empty polygon: there is no width to paint.
 */
export function strokeOutline(points: readonly InkPoint[], options: StrokeOutlineOptions): { readonly x: number; readonly y: number }[] {
  const size = options.size;
  if (!(Number.isFinite(size) && size > 0)) return [];
  const thinning = clampOr(options.thinning, 0, 1, DEFAULT_THINNING);
  const streamline = clampOr(options.streamline, 0, 0.99, DEFAULT_STREAMLINE);
  const taperStart = clampOr(options.taperStart, 0, Number.MAX_VALUE, size * DEFAULT_TAPER);
  const taperEnd = clampOr(options.taperEnd, 0, Number.MAX_VALUE, size * DEFAULT_TAPER);

  const centres = centreLine(points, streamline);
  const nominal = size / 2;
  const floor = nominal * MIN_RADIUS_SHARE;
  // Pressure 0.5 is the nominal radius; the thinning spreads 0..1 linearly around it.
  const widthAt = (pressure: number): number => Math.max(floor, nominal * (1 - thinning + 2 * thinning * pressure));

  const only = centres[0];
  if (only === undefined) return [];
  if (centres.length === 1) {
    const radius = widthAt(only.pressure);
    const circle: { x: number; y: number }[] = [];
    for (let step = 0; step < CAP_SEGMENTS * 2; step += 1) {
      const angle = (Math.PI * step) / CAP_SEGMENTS;
      circle.push({ x: only.x + Math.cos(angle) * radius, y: only.y + Math.sin(angle) * radius });
    }
    return circle;
  }

  // Distance along the centre line, for the tapers.
  const along: number[] = [0];
  for (let index = 1; index < centres.length; index += 1) {
    const a = centres[index - 1];
    const b = centres[index];
    along.push((along[index - 1] ?? 0) + (a !== undefined && b !== undefined ? Math.hypot(b.x - a.x, b.y - a.y) : 0));
  }
  const total = along[along.length - 1] ?? 0;
  // A stroke shorter than both tapers together shares its length between them, so neither end is cut off.
  const startLength = Math.min(taperStart, total / 2);
  const endLength = Math.min(taperEnd, total / 2);

  const radii = centres.map((centre, index) => {
    const distance = along[index] ?? 0;
    const start = startLength > 0 ? easeOut(distance / startLength) : 1;
    const end = endLength > 0 ? easeOut((total - distance) / endLength) : 1;
    return Math.max(floor, widthAt(centre.pressure) * Math.min(start, end));
  });

  // The tangent at each point: the chord across its neighbours, or the one segment at an end. A
  // reversal makes the chord vanish; the point then keeps the tangent before it.
  const tangents: { x: number; y: number }[] = [];
  for (let index = 0; index < centres.length; index += 1) {
    const before = centres[Math.max(0, index - 1)];
    const after = centres[Math.min(centres.length - 1, index + 1)];
    const chord = before !== undefined && after !== undefined ? direction(before, after) : undefined;
    const fallback = tangents[index - 1] ?? { x: 1, y: 0 };
    tangents.push(chord ?? fallback);
  }

  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  for (let index = 0; index < centres.length; index += 1) {
    const centre = centres[index];
    const tangent = tangents[index];
    const radius = radii[index];
    if (centre === undefined || tangent === undefined || radius === undefined) continue;
    // The normal turns the tangent a quarter to the left.
    left.push({ x: centre.x - tangent.y * radius, y: centre.y + tangent.x * radius });
    right.push({ x: centre.x + tangent.y * radius, y: centre.y - tangent.x * radius });
  }

  const first = centres[0];
  const last = centres[centres.length - 1];
  const firstTangent = tangents[0];
  const lastTangent = tangents[tangents.length - 1];
  if (first === undefined || last === undefined || firstTangent === undefined || lastTangent === undefined) return [];
  const firstRadius = radii[0] ?? floor;
  const lastRadius = radii[radii.length - 1] ?? floor;

  const polygon: { x: number; y: number }[] = [...left];
  // The end cap runs from the left side round the front of the tip to the right side.
  const leftAngleEnd = Math.atan2(lastTangent.x, -lastTangent.y);
  arc(last.x, last.y, lastRadius, leftAngleEnd, -Math.PI, polygon);
  for (let index = right.length - 1; index >= 0; index -= 1) {
    const point = right[index];
    if (point !== undefined) polygon.push(point);
  }
  // The start cap runs from the right side round the back of the first point to the left side.
  const rightAngleStart = Math.atan2(-firstTangent.x, firstTangent.y);
  arc(first.x, first.y, firstRadius, rightAngleStart, -Math.PI, polygon);
  return polygon;
}

/** The box of a polygon's vertices, or `undefined` for no vertices. */
export function polygonBounds(polygon: readonly { readonly x: number; readonly y: number }[]): { x: number; y: number; width: number; height: number } | undefined {
  if (polygon.length === 0) return undefined;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of polygon) {
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
