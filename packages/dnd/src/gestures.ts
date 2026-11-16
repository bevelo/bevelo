// Gestures are the step before a drag. A sensor reduces a *drag* and needs the
// session to say what is being dragged; a gesture is smaller and more general —
// a tap, a flick, a spread of two fingers — and a carousel, a drawer or a
// long-press menu wants it without a drag session underneath.
//
// Two rules keep the recogniser as pure as the sensors:
//   - the time is carried on the event, so a replay produces the same result on
//     any machine and a test decides what "held long enough" means;
//   - there is no timer, so a long press is reported when the caller feeds the
//     next event (a move at the held point, as a binding ticks it), never when a
//     setTimeout fires.
//
// One gesture is recognised at a time. A second pointer starts a pinch, and a
// gesture that has already reported is "settled": it stays quiet until every
// pointer is up, so one press cannot produce a long press and then a drag.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point } from "./geometry";

/** What a pointer did, as far as callers are concerned. */
export type GestureKind = "tap" | "long-press" | "swipe" | "drag" | "pinch";

/** The dominant axis of a swipe, in viewport coordinates (y grows downwards). */
export type SwipeDirection = "left" | "right" | "up" | "down";

/**
 * One pointer sample. The binding forwards pointer events, and it may inject a
 * synthetic move at the held point so a press can be recognised while it is
 * still down.
 *
 * pointers is the host's count of pointers currently down. It is metadata: the
 * recogniser counts the pointers it has seen go down itself, because only those
 * have a position and a pinch cannot be measured from a count alone.
 */
export interface GestureEvent {
  type: "down" | "move" | "up" | "cancel";
  pointerId: number;
  x: number;
  y: number;
  /** Milliseconds, from the host's clock. */
  time: number;
  /** How many pointers are currently down (2 means a pinch is possible). */
  pointers?: number;
}

/**
 * A recognised gesture, reported once it settles.
 *
 * distance is the straight-line distance from start to end (not the path
 * travelled), and velocity is that same delta divided by durationMs. direction
 * is set only for a swipe and scale only for a pinch; every other kind omits
 * them rather than carrying undefined, so a presence check is meaningful.
 */
export interface GestureResult {
  kind: GestureKind;
  start: Point;
  end: Point;
  delta: Point;
  distance: number;
  direction?: SwipeDirection;
  velocity: Point;
  scale?: number;
  durationMs: number;
}

/** Thresholds; the defaults live here once, and a caller may override any of them. */
export interface GestureOptions {
  /** A press shorter than this that does not move is a tap. Default 300. */
  longPressMs?: number;
  /** Distance a press may move and still be a tap. Default 8. */
  tapSlop?: number;
  /** Distance that makes a move a swipe/drag rather than a tap. Default 24. */
  swipeDistance?: number;
  /** Velocity (px/ms) that makes it a swipe even under swipeDistance. Default 0.5. */
  swipeVelocity?: number;
  /** Only report swipes whose direction is allowed. Default all four. */
  axes?: readonly SwipeDirection[];
}

/** The recogniser as a component binding holds it: feed events, ask, reset. */
export interface GestureRecognizer {
  /** Returns a result when a gesture settles, undefined while it is still running. */
  handle(event: GestureEvent): GestureResult | undefined;
  /** True while a pointer is down. */
  active(): boolean;
  reset(): void;
}

const ALL_DIRECTIONS: readonly SwipeDirection[] = ["left", "right", "up", "down"];

const DEFAULT_LONG_PRESS_MS = 300;
const DEFAULT_TAP_SLOP = 8;
const DEFAULT_SWIPE_DISTANCE = 24;
const DEFAULT_SWIPE_VELOCITY = 0.5;

/** What the recogniser remembers about the pinch in progress. */
interface PinchState {
  /** Midpoint between the two pointers at the moment the second one went down. */
  readonly startMid: Point;
  readonly startTime: number;
  /** Distance between the two pointers at that same moment. */
  readonly initialSpan: number;
  readonly secondaryId: number;
}

/** The distance between two points; named so the pinch maths reads like prose. */
function spanBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** The point halfway between two pointers, which is what a pinch moves. */
function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * The axis a delta mostly lies on. A tie goes horizontal: the caller asked for
 * one direction and "right/left" is the axis most pointer gestures use.
 */
function dominantDirection(delta: Point): SwipeDirection {
  if (Math.abs(delta.x) >= Math.abs(delta.y)) return delta.x >= 0 ? "right" : "left";
  return delta.y >= 0 ? "down" : "up";
}

/**
 * Average velocity, delta over elapsed time. A zero-length interval reports no
 * velocity instead of Infinity: a replay can contain two events with the same
 * timestamp, and Infinity in a result would poison every comparison downstream.
 */
function velocityOf(delta: Point, durationMs: number): Point {
  if (!(durationMs > 0)) return { x: 0, y: 0 };
  return { x: delta.x / durationMs, y: delta.y / durationMs };
}

/**
 * Builds a recogniser.
 *
 * State is deliberately flat and small: positions of the pointers seen so far,
 * the origin and time of the press, the furthest the primary pointer has been
 * from it, the pinch (if one started) and whether the gesture already reported.
 */
export function createGestureRecognizer(options: GestureOptions = {}): GestureRecognizer {
  const longPressMs = options.longPressMs ?? DEFAULT_LONG_PRESS_MS;
  const tapSlop = options.tapSlop ?? DEFAULT_TAP_SLOP;
  const swipeDistance = options.swipeDistance ?? DEFAULT_SWIPE_DISTANCE;
  const swipeVelocity = options.swipeVelocity ?? DEFAULT_SWIPE_VELOCITY;
  const axes = options.axes ?? ALL_DIRECTIONS;

  /** pointerId -> last known position, inserted in the order the pointers went down. */
  let positions = new Map<number, Point>();
  /** The pointer that went down first; it owns a single-pointer gesture. */
  let primaryId: number | undefined;
  let start: Point = { x: 0, y: 0 };
  let startTime = 0;
  /**
   * The furthest the primary pointer has ever been from start. Classification
   * uses this for "did it move at all", so a pointer that wanders far and
   * returns is not mistaken for a still press; distance in the result stays the
   * net displacement, which is the number a caller animates from.
   */
  let travelled = 0;
  let pinch: PinchState | undefined;
  /** A result was already reported for the press in progress. */
  let settled = false;

  function clear(): void {
    positions = new Map();
    primaryId = undefined;
    start = { x: 0, y: 0 };
    startTime = 0;
    travelled = 0;
    pinch = undefined;
    settled = false;
  }

  /**
   * Drops a pointer that lifted. When the last one is gone the gesture is over,
   * so the whole state resets — including settled, which must not leak into the
   * next press.
   */
  function release(pointerId: number): void {
    positions.delete(pointerId);
    if (positions.size === 0) clear();
  }

  /** The single-pointer result, decided on up. */
  function finishSingle(end: Point, endTime: number): GestureResult | undefined {
    const durationMs = Math.max(0, endTime - startTime);
    const delta: Point = { x: end.x - start.x, y: end.y - start.y };
    const distance = spanBetween(start, end);
    travelled = Math.max(travelled, distance);
    const velocity = velocityOf(delta, durationMs);

    // A still press is a tap or a long press and nothing else. The boundary is
    // inclusive on both sides: travel up to tapSlop is still a tap, and a press
    // that lasts exactly longPressMs is already a long press.
    if (travelled <= tapSlop) {
      return {
        kind: durationMs >= longPressMs ? "long-press" : "tap",
        start,
        end,
        delta,
        distance,
        velocity,
        durationMs,
      };
    }

    const speed = Math.hypot(velocity.x, velocity.y);
    // A swipe is far enough, or quick enough despite being short. "Above" the
    // velocity threshold is strict: exactly at it is still a drag, which is what
    // makes the boundary testable on a replay with exact numbers.
    if (distance >= swipeDistance || speed > swipeVelocity) {
      const direction = dominantDirection(delta);
      // A filtered swipe reports nothing rather than degrading to a drag: the
      // caller asked not to hear about that axis at all.
      if (!axes.includes(direction)) return undefined;
      return { kind: "swipe", start, end, delta, distance, direction, velocity, durationMs };
    }

    return { kind: "drag", start, end, delta, distance, velocity, durationMs };
  }

  /** The pinch result, decided when the first of the two pointers lifts. */
  function finishPinch(active: PinchState, endTime: number): GestureResult | undefined {
    const primary = primaryId === undefined ? undefined : positions.get(primaryId);
    const secondary = positions.get(active.secondaryId);
    if (primary === undefined || secondary === undefined) return undefined;

    const end = midpoint(primary, secondary);
    const durationMs = Math.max(0, endTime - active.startTime);
    const delta: Point = { x: end.x - active.startMid.x, y: end.y - active.startMid.y };
    const distance = Math.hypot(delta.x, delta.y);
    const velocity = velocityOf(delta, durationMs);
    const span = spanBetween(primary, secondary);
    // Two fingers landing on the same pixel give no span to ratio against; the
    // honest answer there is "no scale change", not Infinity or NaN.
    const scale = active.initialSpan > 0 ? span / active.initialSpan : 1;

    return { kind: "pinch", start: active.startMid, end, delta, distance, velocity, scale, durationMs };
  }

  function handle(event: GestureEvent): GestureResult | undefined {
    const at: Point = { x: event.x, y: event.y };

    // A cancel is the one event that reports nothing: it is how a browser takes
    // the gesture back (a scroll, a system gesture), so the press did not happen.
    if (event.type === "cancel") {
      clear();
      return undefined;
    }

    if (event.type === "down") {
      const known = positions.has(event.pointerId);
      positions.set(event.pointerId, at);
      // A repeated down for a pointer already down is a no-op, not a second one.
      if (known) return undefined;

      if (primaryId === undefined) {
        clear();
        positions.set(event.pointerId, at);
        primaryId = event.pointerId;
        start = at;
        startTime = event.time;
        return undefined;
      }

      // A second pointer starts a pinch; it also cancels the pending tap or long
      // press, because the pinch owns the gesture from here on. A third pointer
      // is tracked but does not re-anchor the span.
      if (settled || pinch !== undefined) return undefined;
      const primary = positions.get(primaryId);
      if (primary === undefined) return undefined;
      pinch = {
        startMid: midpoint(primary, at),
        startTime: event.time,
        initialSpan: spanBetween(primary, at),
        secondaryId: event.pointerId,
      };
      return undefined;
    }

    // Every other event is for a pointer the recogniser has seen go down.
    if (!positions.has(event.pointerId)) return undefined;
    positions.set(event.pointerId, at);

    if (event.type === "move") {
      if (settled || pinch !== undefined) return undefined;
      if (event.pointerId !== primaryId) return undefined;

      travelled = Math.max(travelled, spanBetween(start, at));
      const durationMs = Math.max(0, event.time - startTime);
      // A long press is recognised on the first event after the threshold and
      // reported exactly once; later moves and the up stay silent.
      if (durationMs >= longPressMs && travelled <= tapSlop) {
        settled = true;
        const delta: Point = { x: at.x - start.x, y: at.y - start.y };
        return {
          kind: "long-press",
          start,
          end: at,
          delta,
          distance: Math.hypot(delta.x, delta.y),
          velocity: velocityOf(delta, durationMs),
          durationMs,
        };
      }
      return undefined;
    }

    // up
    if (pinch !== undefined) {
      const endsPinch = event.pointerId === primaryId || event.pointerId === pinch.secondaryId;
      const result = settled || !endsPinch ? undefined : finishPinch(pinch, event.time);
      if (result !== undefined) settled = true;
      release(event.pointerId);
      return result;
    }

    if (event.pointerId !== primaryId || settled) {
      release(event.pointerId);
      return undefined;
    }

    const result = finishSingle(at, event.time);
    if (result !== undefined) settled = true;
    release(event.pointerId);
    return result;
  }

  return {
    handle,
    active: () => positions.size > 0,
    reset: clear,
  };
}

/**
 * Recognises a whole event list at once — the seam tests and a replay use.
 *
 * This is the same recogniser run in a loop, so a recorded interaction cannot
 * disagree with the incremental path a live binding uses.
 */
export function recognize(
  events: readonly GestureEvent[],
  options: GestureOptions = {},
): readonly GestureResult[] {
  const recognizer = createGestureRecognizer(options);
  const results: GestureResult[] = [];
  for (const event of events) {
    const result = recognizer.handle(event);
    if (result !== undefined) results.push(result);
  }
  return results;
}
