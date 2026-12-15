// Geometry every engine shares: rect maths, the keyed item track, and the autoscroll
// velocity. Pure and total. A drag is usually mid-flight when an element is
// unmounted or resized, so a measurement can be zero-sized, negative or NaN; bad
// input propagates as NaN or an empty result, never as an exception.
//
// Stability is stated per declaration: the rect maths is settled, the track and the
// autoscroll maths are new.

import type { Point, Rect, Size } from "../types";

export type { Point, Rect, Size } from "../types";

/**
 * @experimental
 * A layout axis: `x` is horizontal, `y` vertical.
 */
export type Axis = "x" | "y";

/**
 * @stable
 * The box two rects share, or undefined when they do not overlap.
 *
 * Rects that merely touch along an edge share no area and are reported as no
 * intersection: every caller treats a zero-area collision the same as none, and
 * reporting one made neighbouring drop targets fire on a boundary pixel.
 */
export function intersection(a: Rect, b: Rect): Rect | undefined {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  // A positive test rather than "if (!right) return undefined" so that a NaN
  // measurement also falls through to undefined instead of producing a box.
  if (!(right > left) || !(bottom > top)) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * @stable
 * The centre of a rect, the point every collision strategy scores from.
 */
export function center(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * @stable
 * Shared area of two rects; 0 when they do not overlap.
 */
export function intersectionArea(a: Rect, b: Rect): number {
  const shared = intersection(a, b);
  return shared === undefined ? 0 : shared.width * shared.height;
}

/**
 * @stable
 * Distance between the centres of two rects.
 */
export function distanceBetween(a: Rect, b: Rect): number {
  const first = center(a);
  const second = center(b);
  return Math.hypot(second.x - first.x, second.y - first.y);
}

/**
 * @stable
 * Whether a point lies inside a rect, its edges included.
 *
 * A negative width or height is normalised: DOMRect never has inverted bounds,
 * but a rect assembled by hand (a test fixture, an RTL or zoomed container) can,
 * and silently returning false there produced drags that would not start.
 */
export function rectContains(rect: Rect, point: Point): boolean {
  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

/**
 * @experimental
 * Clamps a numeric value into `[min, max]`.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * @stable
 * Moves a point to the nearest position inside the rect.
 */
export function clampPoint(point: Point, rect: Rect): Point {
  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);
  return {
    x: clamp(point.x, left, right),
    y: clamp(point.y, top, bottom),
  };
}

/**
 * @stable
 * Grows a rect by the same amount on every side; a negative amount shrinks it.
 * This is how a drop target gets a tolerance ring without its element changing.
 */
export function expandRect(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + by * 2,
    height: rect.height + by * 2,
  };
}

/**
 * @stable
 * Moves a rect by a delta, keeping its size: the rect of a dragged preview.
 */
export function translateRect(rect: Rect, delta: Point): Rect {
  return {
    x: rect.x + delta.x,
    y: rect.y + delta.y,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * @experimental
 * The rect's start edge on `axis`: `x` for the horizontal axis, `y` for the vertical.
 */
export function axisStart(rect: Rect, axis: Axis): number {
  return axis === "x" ? rect.x : rect.y;
}

/**
 * @experimental
 * The extent along `axis`: width for the horizontal axis, height for the vertical.
 */
export function axisSize(rect: Rect | Size, axis: Axis): number {
  return axis === "x" ? rect.width : rect.height;
}

/**
 * @experimental
 * A run of keyed slots along one axis, in content coordinates: offset 0 is the start of the
 * zone's content, and scrolling does not change any answer. Slots fill `lanes` row-major, so a
 * uniform card grid is a track with lanes > 1.
 * Invariants: startOf is non-decreasing in row order; keyAt and indexOf are inverses on
 * [0, count); `version` changes whenever any other answer could change.
 */
export interface ItemTrack {
  readonly count: number;
  readonly lanes: number;
  readonly total: number;
  readonly version: number;
  /** The key of slot `index`. Throws a RangeError outside [0, count). */
  keyAt(index: number): string;
  /** The slot of `key`, or -1 when absent. */
  indexOf(key: string): number;
  /** The start offset of the row that holds slot `index`. */
  startOf(index: number): number;
  /** The main-axis size of slot `index`. */
  sizeOf(index: number): number;
  /** The full content rect of slot `index`, when the track keeps exact measured geometry. */
  rectOf?(index: number): Rect;
  /** The first slot of the row containing `offset`, clamped to the track; -1 when empty. */
  indexAt(offset: number): number;
}

function outOfRange(index: number, count: number): RangeError {
  return new RangeError("track slot " + index + " is outside [0, " + count + ")");
}

/**
 * @experimental
 * The track with no slots: every lookup misses and `indexAt` answers -1.
 */
export const emptyTrack: ItemTrack = {
  count: 0,
  lanes: 1,
  total: 0,
  version: 0,
  keyAt(index: number): string {
    throw outOfRange(index, 0);
  },
  indexOf: () => -1,
  startOf: () => 0,
  sizeOf: () => 0,
  indexAt: () => -1,
};

/** Rects closer than this on the main axis start the same row. */
const SAME_ROW_PX = 0.5;

/**
 * @experimental
 * A track over measured rects, in `keys` order (the zone's items); keys without a rect are
 * skipped. `rectOf` answers in content coordinates. Lanes are the run of leading rects that
 * share the first rect's main-axis start, so a wrapped uniform grid becomes a multi-lane track.
 * Row starts are clamped to be non-decreasing, which keeps the invariant when the DOM order
 * and `keys` disagree mid-commit. O(n) to build, O(log n) per `indexAt`.
 */
export function trackFromRects(
  keys: readonly string[],
  rectOf: (key: string) => Rect | undefined,
  axis: Axis,
  version: number,
): ItemTrack {
  const slotKeys: string[] = [];
  const starts: number[] = [];
  const sizes: number[] = [];
  const cross: number[] = [];
  const indexes = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!;
    if (indexes.has(key)) continue;
    const rect = rectOf(key);
    if (rect === undefined) continue;
    const start = axisStart(rect, axis);
    const size = axisSize(rect, axis);
    if (!Number.isFinite(start) || !Number.isFinite(size)) continue;
    indexes.set(key, slotKeys.length);
    slotKeys.push(key);
    starts.push(start);
    sizes.push(size);
    cross.push(axis === "x" ? rect.y : rect.x, axis === "x" ? rect.height : rect.width);
  }
  const count = slotKeys.length;
  if (count === 0) return { ...emptyTrack, version };

  let lanes = 1;
  const firstStart = starts[0] ?? 0;
  while (lanes < count && Math.abs((starts[lanes] ?? Number.NaN) - firstStart) < SAME_ROW_PX) lanes += 1;

  const rows = Math.ceil(count / lanes);
  const rowStarts = new Float64Array(rows);
  let total = 0;
  let previous = Number.NEGATIVE_INFINITY;
  for (let row = 0; row < rows; row += 1) {
    let start = Number.POSITIVE_INFINITY;
    for (let slot = row * lanes; slot < Math.min(count, (row + 1) * lanes); slot += 1) {
      const slotStart = starts[slot] ?? 0;
      start = Math.min(start, slotStart);
      total = Math.max(total, slotStart + (sizes[slot] ?? 0));
    }
    previous = Math.max(previous, start);
    rowStarts[row] = previous;
  }

  return {
    count,
    lanes,
    total,
    version,
    keyAt(index: number): string {
      const key = slotKeys[index];
      if (key === undefined) throw outOfRange(index, count);
      return key;
    },
    indexOf: (key) => indexes.get(key) ?? -1,
    startOf: (index) => rowStarts[Math.floor(index / lanes)] ?? 0,
    sizeOf: (index) => sizes[index] ?? 0,
    rectOf(index: number): Rect {
      const start = starts[index];
      const size = sizes[index];
      if (start === undefined || size === undefined) throw outOfRange(index, count);
      const at = index * 2;
      const crossStart = cross[at]!;
      const crossSize = cross[at + 1]!;
      return axis === "x" ? { x: start, y: crossStart, width: size, height: crossSize } : { x: crossStart, y: start, width: crossSize, height: size };
    },
    indexAt(offset: number): number {
      // Last row whose start is at or before the offset; row 0 when the offset precedes it.
      let low = 0;
      let high = rows - 1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if ((rowStarts[mid] ?? 0) <= offset) low = mid;
        else high = mid - 1;
      }
      return low * lanes;
    },
  };
}

/**
 * @experimental
 * The slot under a main-axis offset and a cross-axis fraction in [0, 1): the row from
 * `indexAt`, the lane from the fraction, clamped to the last slot. -1 on an empty track.
 */
export function slotAt(track: ItemTrack, offset: number, crossFraction: number): number {
  const rowFirst = track.indexAt(offset);
  if (rowFirst < 0) return -1;
  const fraction = Number.isFinite(crossFraction) ? crossFraction : 0;
  const lane = Math.min(track.lanes - 1, Math.max(0, Math.floor(fraction * track.lanes)));
  return Math.min(track.count - 1, rowFirst + lane);
}

/**
 * @experimental
 * How autoscroll ramps: `threshold` is the edge band in px, `maxSpeed` the speed at the edge in px/s.
 */
export interface AutoscrollPolicy {
  readonly threshold: number;
  readonly maxSpeed: number;
}

/**
 * @experimental
 * A 40 px edge band ramping to 900 px/s.
 */
export const defaultAutoscroll: AutoscrollPolicy = { threshold: 40, maxSpeed: 900 };

/** Which directions a scroller can still move. */
interface ScrollRoom {
  readonly up: boolean;
  readonly down: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

/**
 * @experimental
 * Velocity in px/s per axis for a pointer near the edge of `frame`. Speed ramps quadratically
 * inside `threshold`, so the last pixels respond more than the first. The nearer edge wins, a
 * pointer past an edge scrolls at full speed, and an axis whose direction is exhausted
 * (`canScroll`) answers 0. Non-finite input answers 0.
 */
export function autoscrollVelocity(
  pointer: Point,
  frame: Rect,
  canScroll: ScrollRoom,
  policy: AutoscrollPolicy = defaultAutoscroll,
): Point {
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y) || !(policy.threshold > 0)) {
    return { x: 0, y: 0 };
  }
  return {
    x: axisVelocity(pointer.x, frame.x, frame.width, canScroll.left, canScroll.right, policy),
    y: axisVelocity(pointer.y, frame.y, frame.height, canScroll.up, canScroll.down, policy),
  };
}

function axisVelocity(
  position: number,
  start: number,
  size: number,
  canBack: boolean,
  canForward: boolean,
  policy: AutoscrollPolicy,
): number {
  if (!(size > 0)) return 0;
  const fromStart = position - start;
  const fromEnd = start + size - position;
  const towardsStart = fromStart <= fromEnd;
  const depth = towardsStart ? fromStart : fromEnd;
  if (depth >= policy.threshold) return 0;
  if (towardsStart ? !canBack : !canForward) return 0;
  const intensity = Math.min(1, (policy.threshold - depth) / policy.threshold);
  const speed = policy.maxSpeed * intensity * intensity;
  if (!(speed > 0)) return 0;
  return towardsStart ? -speed : speed;
}

/**
 * @experimental
 * Whether two points have identical coordinates.
 */
export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * @experimental
 * Whether two rects have identical coordinates and sizes.
 */
export function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * @experimental
 * Non-allocating half-open positive-area intersection check matching `intersection(a, b) !== undefined`.
 */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return !(
    Math.min(a.x + a.width, b.x + b.width) <= Math.max(a.x, b.x) ||
    Math.min(a.y + a.height, b.y + b.height) <= Math.max(a.y, b.y)
  );
}

/**
 * @experimental
 * Whether `point` lies inside `polygon` under the even-odd ray-casting rule.
 */
export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index]!;
    const b = polygon[previous]!;
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}
