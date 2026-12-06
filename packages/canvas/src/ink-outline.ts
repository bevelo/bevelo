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

/** An ease-out from 0 to 1: a taper narrows quickly at the very tip and flattens into the body. */
function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * (2 - clamped);
}

/** Bounded reusable scratch buffer for `strokeOutline` (4 * N floats). */
const MAX_SCRATCH_POINTS = 1024;
let scratchBuf = new Float64Array(1024);

function ensureScratch(pointsCount: number): Float64Array {
  const needed = pointsCount * 4;
  if (needed > MAX_SCRATCH_POINTS * 4) return new Float64Array(needed);
  if (needed > scratchBuf.length) {
    let cap = scratchBuf.length;
    while (cap < needed) cap *= 2;
    scratchBuf = new Float64Array(Math.min(cap, MAX_SCRATCH_POINTS * 4));
  }
  return scratchBuf;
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

  let lastFinite = -1;
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const p = points[i]!;
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      lastFinite = i;
      break;
    }
  }
  if (lastFinite < 0) return [];

  const maxLen = lastFinite + 1;
  const buf = ensureScratch(maxLen);
  const cxOff = 0;
  const cyOff = maxLen;
  const cpOff = maxLen * 2;
  const alongOff = maxLen * 3;
  const follow = 1 - streamline;
  let count = 0;

  for (let i = 0; i <= lastFinite; i += 1) {
    const point = points[i]!;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const pressure = pressureOf(point);
    if (count === 0) {
      buf[cxOff] = point.x;
      buf[cyOff] = point.y;
      buf[cpOff] = pressure;
      count = 1;
      continue;
    }
    const prevX = buf[cxOff + count - 1]!;
    const prevY = buf[cyOff + count - 1]!;
    const x = i === lastFinite ? point.x : prevX + (point.x - prevX) * follow;
    const y = i === lastFinite ? point.y : prevY + (point.y - prevY) * follow;
    if (Math.hypot(x - prevX, y - prevY) <= SAME_POINT) {
      // A repeat keeps the firmer pressure, so a pause with the pen down does not thin the stroke.
      if (pressure > buf[cpOff + count - 1]!) buf[cpOff + count - 1] = pressure;
      continue;
    }
    buf[cxOff + count] = x;
    buf[cyOff + count] = y;
    buf[cpOff + count] = pressure;
    count += 1;
  }

  const nominal = size / 2;
  const floor = nominal * MIN_RADIUS_SHARE;
  const thinBase = 1 - thinning;
  const thinScale = 2 * thinning;

  if (count === 1) {
    const p0 = buf[cpOff]!;
    const radius = Math.max(floor, nominal * (thinBase + thinScale * p0));
    const ox = buf[cxOff]!;
    const oy = buf[cyOff]!;
    const circle = new Array<{ x: number; y: number }>(CAP_SEGMENTS * 2);
    for (let step = 0; step < CAP_SEGMENTS * 2; step += 1) {
      const angle = (Math.PI * step) / CAP_SEGMENTS;
      circle[step] = { x: ox + Math.cos(angle) * radius, y: oy + Math.sin(angle) * radius };
    }
    return circle;
  }

  // Distance along the centre line, for the tapers.
  buf[alongOff] = 0;
  for (let i = 1; i < count; i += 1) {
    buf[alongOff + i] = buf[alongOff + i - 1]! + Math.hypot(buf[cxOff + i]! - buf[cxOff + i - 1]!, buf[cyOff + i]! - buf[cyOff + i - 1]!);
  }
  const total = buf[alongOff + count - 1]!;
  // A stroke shorter than both tapers together shares its length between them, so neither end is cut off.
  const startLength = Math.min(taperStart, total / 2);
  const endLength = Math.min(taperEnd, total / 2);

  const capPoints = CAP_SEGMENTS - 1;
  const polygon = new Array<{ x: number; y: number }>(count * 2 + capPoints * 2);
  const rightBase = count + capPoints + count - 1;

  let prevTx = 1;
  let prevTy = 0;
  let firstTx = 1;
  let firstTy = 0;
  let firstRadius = floor;
  let lastRadius = floor;

  for (let i = 0; i < count; i += 1) {
    const distance = buf[alongOff + i]!;
    const start = startLength > 0 ? easeOut(distance / startLength) : 1;
    const end = endLength > 0 ? easeOut((total - distance) / endLength) : 1;
    const width = Math.max(floor, nominal * (thinBase + thinScale * buf[cpOff + i]!));
    const radius = Math.max(floor, width * (start < end ? start : end));

    const before = i === 0 ? 0 : i - 1;
    const after = i === count - 1 ? count - 1 : i + 1;
    const dx = buf[cxOff + after]! - buf[cxOff + before]!;
    const dy = buf[cyOff + after]! - buf[cyOff + before]!;
    const length = Math.hypot(dx, dy);
    let tx: number;
    let ty: number;
    if (length > SAME_POINT) {
      tx = dx / length;
      ty = dy / length;
    } else {
      tx = prevTx;
      ty = prevTy;
    }
    prevTx = tx;
    prevTy = ty;

    if (i === 0) {
      firstTx = tx;
      firstTy = ty;
      firstRadius = radius;
    }
    if (i === count - 1) {
      lastRadius = radius;
    }

    const px = buf[cxOff + i]!;
    const py = buf[cyOff + i]!;
    const nx = ty * radius;
    const ny = tx * radius;
    // The normal turns the tangent a quarter to the left.
    polygon[i] = { x: px - nx, y: py + ny };
    polygon[rightBase - i] = { x: px + nx, y: py - ny };
  }

  const lastX = buf[cxOff + count - 1]!;
  const lastY = buf[cyOff + count - 1]!;
  const leftAngleEnd = Math.atan2(prevTx, -prevTy);
  for (let step = 1; step < CAP_SEGMENTS; step += 1) {
    const angle = leftAngleEnd - (Math.PI * step) / CAP_SEGMENTS;
    polygon[count + step - 1] = {
      x: lastX + Math.cos(angle) * lastRadius,
      y: lastY + Math.sin(angle) * lastRadius,
    };
  }

  const firstX = buf[cxOff]!;
  const firstY = buf[cyOff]!;
  const rightAngleStart = Math.atan2(-firstTx, firstTy);
  const startCapOffset = count + capPoints + count;
  for (let step = 1; step < CAP_SEGMENTS; step += 1) {
    const angle = rightAngleStart - (Math.PI * step) / CAP_SEGMENTS;
    polygon[startCapOffset + step - 1] = {
      x: firstX + Math.cos(angle) * firstRadius,
      y: firstY + Math.sin(angle) * firstRadius,
    };
  }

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
