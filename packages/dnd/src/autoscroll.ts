// Autoscroll is a policy, not a loop: it answers "how far should the container
// move over this interval" and leaves the timer, the frame and the scrolling to
// the binding. That is what makes the acceleration testable page by page.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect } from "./geometry";

/** Everything the policy needs: geometry, the clock, and the previous tick. */
export interface AutoscrollInput {
  /** Pointer position in viewport coordinates. */
  readonly pointer: Point;
  /** The scrollable area in viewport coordinates. */
  readonly viewport: Rect;
  /** Current time, from the injected clock. */
  readonly now: number;
  /** Time of the previous tick; the difference is the interval being paid for. */
  readonly lastAt: number;
  /** Size of the edge zone that triggers scrolling. */
  readonly threshold?: number;
  /** Speed at the very edge, in pixels per second. */
  readonly maxSpeed?: number;
}

/**
 * A suspended tab or a paused driver can report a gap of seconds; paying that
 * gap out at full speed scrolls the list far past the pointer. Capping the
 * interval keeps one tick to one sane step.
 */
const MAX_TICK_MS = 100;

/**
 * The displacement for one tick, or undefined when nothing should move.
 *
 * Speed accelerates quadratically as the pointer approaches the edge (rejected
 * alternative: a constant speed inside the zone, which feels dead because the
 * last few pixels and the first few pixels respond identically). The result is
 * a distance, not a velocity: the caller applies it to scrollLeft/scrollTop
 * without multiplying by the interval again.
 *
 * Undefined is the honest answer for "do not scroll": a zero displacement would
 * make every caller check for zero, and an empty viewport, a non-positive
 * threshold or a non-advancing clock all mean the same thing.
 */
export function computeAutoscroll(input: AutoscrollInput): Point | undefined {
  const { pointer, viewport, now, lastAt } = input;
  const threshold = input.threshold ?? 40;
  const maxSpeed = input.maxSpeed ?? 600;

  const elapsed = now - lastAt;
  if (!Number.isFinite(elapsed) || elapsed <= 0) return undefined;
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return undefined;
  if (viewport.width <= 0 && viewport.height <= 0) return undefined;
  if (threshold <= 0) return undefined;

  const seconds = Math.min(elapsed, MAX_TICK_MS) / 1000;
  const x = axisStep(pointer.x, viewport.x, viewport.width, threshold, maxSpeed, seconds);
  const y = axisStep(pointer.y, viewport.y, viewport.height, threshold, maxSpeed, seconds);
  if (x === 0 && y === 0) return undefined;
  return { x, y };
}

/**
 * One axis of the policy.
 *
 * The nearer edge wins, so a viewport narrower than twice the threshold still
 * scrolls towards the side the pointer is closest to instead of oscillating.
 * A pointer outside the viewport is already at full intensity: depth is negative
 * and the clamp turns it into the maximum speed.
 */
function axisStep(
  position: number,
  start: number,
  size: number,
  threshold: number,
  maxSpeed: number,
  seconds: number,
): number {
  if (!(size > 0)) return 0;
  const fromStart = position - start;
  const fromEnd = start + size - position;
  const towardsStart = fromStart <= fromEnd;
  const depth = towardsStart ? fromStart : fromEnd;
  if (depth >= threshold) return 0;
  const raw = (threshold - depth) / threshold;
  const intensity = raw < 0 ? 0 : raw > 1 ? 1 : raw;
  const speed = maxSpeed * intensity * intensity;
  return (towardsStart ? -1 : 1) * speed * seconds;
}
