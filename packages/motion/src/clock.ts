// Time is an input, not a global.
//
// Every animation in this package asks a Scheduler for the current time and for
// the next frame. That is the entire seam: in a browser it is
// requestAnimationFrame; in a test it is createManualScheduler() and advance().
// Nothing else in the package reads a clock, so the same code produces the same
// values in both places.
//
// Rejected alternatives:
// - Date.now(): rAF hands out a high-resolution timestamp from the same epoch as
//   performance.now(), so mixing them produces negative deltas on long frames.
// - Letting the animation loop call rAF directly: then a component could not run
//   the motion in a test, in a worker, or with a fixed clock.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** Frame budget for 60fps, used by the fallback scheduler and the manual clock. */
const FRAME_MS = 16;

/**
 * The clock seam. Anything that animates over time takes one of these instead of
 * reading the time itself, which is what makes the motion deterministic.
 */
export interface Scheduler {
  /** Current time in milliseconds, in the same epoch the frame callback receives. */
  now(): number;
  /**
   * Schedules `callback` for the next frame and returns a handle for {@link Scheduler.cancel}.
   * The callback receives the frame's timestamp, not the time the request was made.
   */
  request(callback: (now: number) => void): number;
  /** Cancels a pending request. Cancelling an unknown or already-fired handle is a no-op. */
  cancel(handle: number): void;
}

/**
 * A scheduler a test drives by hand. `advance` is the only source of time: no
 * callbacks run until it is called, which is what makes frame-by-frame
 * assertions possible.
 */
export interface ManualScheduler extends Scheduler {
  /**
   * Moves the clock forward by `ms`, delivering frames on the way at the same
   * cadence requestAnimationFrame would (one frame per {@link FRAME_MS}), so a
   * test observes the same intermediate values a browser would show.
   *
   * The last step is shortened to land exactly on `target`: a test that advances
   * by an animation's duration must see the frame at that duration. Rejected:
   * dropping the partial step, which forces every test to add a trailing tick and
   * makes "advance(300) is finished" false.
   *
   * Throws a RangeError for a negative or non-finite duration; a clock that
   * silently ignores such a value hides a caller bug for the rest of the test.
   */
  advance(ms: number): void;
}

/**
 * The real scheduler: performance.now() plus requestAnimationFrame, with a
 * setTimeout(16) fallback for environments that have no rAF (workers, older
 * jsdom, some test runners).
 *
 * Handles come from this module's own counter rather than the browser's: rAF and
 * setTimeout have separate, overlapping id spaces, so using the raw ids would let
 * a cancel hit the wrong pending callback.
 */
export function createScheduler(): Scheduler {
  const cancels = new Map<number, () => void>();
  let nextHandle = 1;

  const now = (): number =>
    typeof globalThis.performance !== "undefined" ? globalThis.performance.now() : Date.now();

  return {
    now,
    request(callback: (now: number) => void): number {
      const handle = nextHandle;
      nextHandle += 1;
      if (typeof globalThis.requestAnimationFrame === "function") {
        const frame = globalThis.requestAnimationFrame((time) => {
          cancels.delete(handle);
          callback(time);
        });
        cancels.set(handle, () => globalThis.cancelAnimationFrame(frame));
      } else {
        const timer = globalThis.setTimeout(() => {
          cancels.delete(handle);
          callback(now());
        }, FRAME_MS);
        cancels.set(handle, () => globalThis.clearTimeout(timer));
      }
      return handle;
    },
    cancel(handle: number): void {
      const cancel = cancels.get(handle);
      if (!cancel) return;
      cancels.delete(handle);
      cancel();
    },
  };
}

/**
 * The scheduler tests use. Frames are delivered one at a time as the clock moves,
 * never batched, because batching would hide the intermediate values a visual
 * regression depends on.
 */
export function createManualScheduler(): ManualScheduler {
  let time = 0;
  let nextHandle = 1;
  let queue = new Map<number, (now: number) => void>();
  // The frame currently being delivered. A callback that cancels another callback
  // in the same frame must be honoured, so cancel() reaches into this map too.
  let delivering: Map<number, (now: number) => void> | null = null;

  return {
    now: () => time,
    request(callback: (now: number) => void): number {
      const handle = nextHandle;
      nextHandle += 1;
      queue.set(handle, callback);
      return handle;
    },
    cancel(handle: number): void {
      queue.delete(handle);
      delivering?.delete(handle);
    },
    advance(ms: number): void {
      if (!Number.isFinite(ms) || ms < 0) {
        throw new RangeError(`advance() needs a finite, non-negative duration, received ${ms}`);
      }
      const target = time + ms;
      while (time < target) {
        const remaining = target - time;
        if (!(remaining > 0)) break;
        time = Math.min(time + FRAME_MS, target);
        const frame = queue;
        queue = new Map();
        delivering = frame;
        try {
          for (const [handle, callback] of frame) {
            // Delete before invoking: a callback that cancels itself, or a later
            // callback in this frame, must not run twice.
            frame.delete(handle);
            callback(time);
          }
        } finally {
          delivering = null;
        }
      }
    },
  };
}
