// Pointer velocity from a tracker's signals, for the consumers that throw (momentum,
// flings, swipes). A drag that only follows the pointer never imports it.
//
// @stable — follows semver.

import type { Point, PointerSignal } from "./types";

/**
 * How still a pointer has to be before its velocity reads as zero, in ms.
 *
 * The bug this exists for: a flick is "move fast, then lift", and the lift is a sample with
 * no movement, so the velocity computed from the last two samples is exactly 0 — the throw
 * gets no momentum at all from the most ordinary gesture there is. The fix keeps the last
 * movement's velocity and decays it over this window; the number is the point where a
 * held-still finger should read as a stop. Rejected alternative: report the raw last-sample
 * velocity and let every host decay it, which is the same arithmetic written once per host.
 */
const STILLNESS_MS = 60;

/**
 * Creates a velocity reader for one tracker's presses. Feed it every signal; it answers the
 * velocity in CSS px per millisecond after that sample: the last movement's, faded out while
 * the pointer rests. A `press` signal starts over. Samples that share a timestamp keep the
 * previous velocity, where the division would be Infinity, not "fast".
 */
export function createVelocityTracker(): (signal: PointerSignal) => Point {
  let x = 0;
  let y = 0;
  let t = 0;
  let vx = 0;
  let vy = 0;
  let movedAt = 0;
  return (signal) => {
    const dt = signal.t - t;
    if (signal.phase === "press") {
      vx = 0;
      vy = 0;
      movedAt = 0;
    } else if (dt > 0 && (signal.x !== x || signal.y !== y)) {
      vx = (signal.x - x) / dt;
      vy = (signal.y - y) / dt;
      movedAt = signal.t;
    }
    x = signal.x;
    y = signal.y;
    t = signal.t;
    const idle = t - movedAt;
    const factor = movedAt === 0 || idle >= STILLNESS_MS ? 0 : 1 - idle / STILLNESS_MS;
    return { x: factor && vx * factor, y: factor && vy * factor };
  };
}
