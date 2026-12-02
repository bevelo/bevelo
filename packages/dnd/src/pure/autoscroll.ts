// Autoscroll for one timer tick: the runtime velocity paid out over the interval since the
// previous tick. The ramp itself lives in `@bevelo/runtime/geometry` (`autoscrollVelocity`).
//
// @experimental — may change in any minor release.

import { autoscrollVelocity } from "@bevelo/runtime/geometry";
import type { Point, Rect } from "@bevelo/runtime/geometry";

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

const anyDirection = { up: true, down: true, left: true, right: true };

/**
 * The displacement for one tick, or undefined when nothing should move. The result is a
 * distance, not a velocity: the caller applies it to scrollLeft/scrollTop as is.
 */
export function computeAutoscroll(input: AutoscrollInput): Point | undefined {
  const elapsed = input.now - input.lastAt;
  if (!Number.isFinite(elapsed) || elapsed <= 0) return undefined;
  const velocity = autoscrollVelocity(input.pointer, input.viewport, anyDirection, {
    threshold: input.threshold ?? 40,
    maxSpeed: input.maxSpeed ?? 600,
  });
  if (velocity.x === 0 && velocity.y === 0) return undefined;
  const seconds = Math.min(elapsed, MAX_TICK_MS) / 1000;
  return { x: velocity.x * seconds, y: velocity.y * seconds };
}
