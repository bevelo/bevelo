// One animation loop, driven by an injected scheduler.
//
// The loop owns one piece of playback state — `elapsedMs`, integrated from
// frame deltas — and derives everything else from it: value = f(elapsed / d).
// Pause freezes the integration, speed scales it, reverse negates it, and a
// time jump rewrites it. There is no accumulating *value* to drift: every tick
// re-reads the clock, so a missed frame costs its delta, never its position.
//
// Rejected alternatives:
// - Requesting the next frame before running the current one (a self-rescheduling
//   loop): it keeps the animation alive one frame too long after stop() and hides
//   which frame produced which value.
// - Rejecting `finished` on stop(): every caller would need a catch, and "the
//   motion ended without reaching the target" is a normal outcome, not an error.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Scheduler } from "./clock";
import { linear, type Easing } from "./easing";
import { solveSpring, type SpringConfig } from "./spring";

/**
 * What the animation needs from its host. The driver is the only thing that knows
 * whether the user asked for reduced motion; the loop just obeys.
 */
export interface Driver {
  readonly scheduler: Scheduler;
  /** True when the user asked the OS to reduce motion, checked when a motion starts. */
  reducedMotion(): boolean;
}

/** A running or finished motion. */
export interface Animation {
  /** True once no further frames will run, whether it completed or was stopped. */
  readonly done: boolean;
  /**
   * Ends the motion without calling `onComplete`. Resolves `finished`; idempotent.
   * The target value is *not* forced, because the caller interrupted the motion on
   * purpose (a reversal, a new target) and will set its own value.
   */
  stop(): void;
  /** Resolves when the motion ends, by completion or by `stop()`. Never rejects. */
  readonly finished: Promise<void>;
  /**
   * Freezes the motion where it is: no frames are requested and `finished` stays
   * pending. `play()` resumes from the same value — the pause is not a jump.
   */
  pause(): void;
  /** Resumes a paused motion. A no-op while running, paused-never, or done. */
  play(): void;
  /**
   * Swaps the direction of travel: a motion heading for `to` turns back toward
   * `from` and completes there. Reversing twice returns to the original
   * direction. A no-op once `done` — a finished motion does not resurrect.
   */
  reverse(): void;
  /**
   * The position inside the motion, in milliseconds (0 to `durationMs`).
   * Setting it renders the jumped-to value synchronously — a scrubber sees the
   * card move while paused — but does not restart timing, so a jump mid-flight
   * keeps the current rate. Ignored once `done`.
   */
  time: number;
  /**
   * Playback rate multiplier: 1 is real time, 2 is double, -1 plays backwards
   * (the same thing `reverse()` sets up). `0` freezes the motion in place like
   * `pause()` but keeps the frame alive. Must be finite.
   */
  speed: number;
}

/** Default duration for an easing motion when the caller does not supply one. */
const DEFAULT_DURATION_MS = 300;

interface AnimateBase {
  /** Value at the start of the motion. */
  readonly from: number;
  /** Value at the end of the motion. */
  readonly to: number;
  /** Clock and reduced-motion policy. */
  readonly driver: Driver;
  /** Called once per frame with the interpolated value and its 0..1 progress. */
  readonly onUpdate?: (value: number, progress: number) => void;
  /** Called once when the motion reaches the target. Not called after `stop()`. */
  readonly onComplete?: () => void;
}

/** A motion whose duration comes from the spring itself. */
export interface SpringAnimateOptions extends AnimateBase {
  readonly spring: SpringConfig;
}

/** A motion shaped by a curve over a fixed duration. */
export interface EasingAnimateOptions extends AnimateBase {
  readonly easing: Easing;
  /** Total duration in milliseconds. Defaults to 300. */
  readonly durationMs?: number;
}

/**
 * The motion to run: a spring (physical, duration implied) or an easing over a
 * duration. A discriminated union rather than an optional pair, so "both" and
 * "neither" are unrepresentable.
 */
export type AnimateOptions = SpringAnimateOptions | EasingAnimateOptions;

function requireFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`animate ${name} must be finite, received ${value}`);
  }
}

/**
 * Runs a motion from `from` to `to`, sampling it once per scheduler frame.
 *
 * Degenerate motions complete synchronously inside this call with a single update
 * at the target: reduced motion, and a zero-length motion (a spring whose endpoints
 * are equal). Rejected: scheduling one empty frame for them, which delays the
 * final value by a frame for no observable motion and forces callers to handle
 * "done immediately after construction" anyway.
 *
 * The last frame always reports exactly `to` and progress 1, not a value 1e-9
 * short of it, so a component's final state is exactly the requested one.
 */
export function animate(options: AnimateOptions): Animation {
  const { from, to, driver, onUpdate, onComplete } = options;
  requireFinite("from", from);
  requireFinite("to", to);

  const isSpring = "spring" in options;
  const spring = isSpring ? solveSpring({ ...options.spring, from, to }) : null;
  const easing: Easing = isSpring ? linear : options.easing;
  const requestedDuration = isSpring ? 0 : (options.durationMs ?? DEFAULT_DURATION_MS);
  requireFinite("durationMs", requestedDuration);
  if (requestedDuration < 0) {
    throw new RangeError(`animate durationMs must be >= 0, received ${requestedDuration}`);
  }

  // Kept in seconds for the sampler and in milliseconds for the scheduler budget,
  // so sampling never round-trips through *1000 / 1000.
  const springSeconds = spring ? spring.duration() : 0;
  const durationMs = spring ? springSeconds * 1000 : requestedDuration;
  /** Value at 0..1 progress; the only place the motion's shape is decided. */
  const sample = (progress: number): number =>
    spring ? spring.at(progress * springSeconds) : from + (to - from) * easing(progress);

  let done = false;
  let handle: number | null = null;
  let resolveFinished: () => void = () => {};
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });

  /**
   * Playback state. The motion is integrated, not timestamp-derived: each tick
   * adds `dt * rate` to `elapsedMs`, which is what makes pause (rate frozen),
   * speed (rate scaled) and reverse (rate negated) three views of one number
   * rather than three loops. Drift is bounded by the same argument the old
   * timestamp model made — every tick re-reads the clock, so a missed frame
   * costs its delta, never its position.
   */
  let elapsedMs = 0;
  let lastNow = 0;
  let rate = 1;
  let playing = true;

  /** Ends the motion from the outside: no final update, no onComplete. */
  const stop = (): void => {
    if (done) return;
    done = true;
    if (handle !== null) {
      driver.scheduler.cancel(handle);
      handle = null;
    }
    resolveFinished();
  };

  /** The finish both directions share: the boundary value, the callback, the promise. */
  const finishAt = (value: number, progress: number): void => {
    done = true;
    onUpdate?.(value, progress);
    onComplete?.();
    resolveFinished();
  };

  const completeNow = (): void => {
    done = true;
    onUpdate?.(to, 1);
    onComplete?.();
    resolveFinished();
  };

  const pause = (): void => {
    playing = false;
    if (handle !== null) {
      driver.scheduler.cancel(handle);
      handle = null;
    }
  };

  const play = (): void => {
    if (done || playing) return;
    playing = true;
    lastNow = driver.scheduler.now();
    handle = driver.scheduler.request(tick);
  };

  const reverse = (): void => {
    if (done) return;
    // rate 0 is the frozen state speed allows; reversing it picks the backward
    // direction rather than staying parked at zero.
    rate = rate === 0 ? -1 : -rate;
    // A paused motion keeps its pause; play() picks the new direction up.
  };

  if (durationMs <= 0 || driver.reducedMotion()) {
    completeNow();
    return {
      get done() { return done; },
      stop: () => {},
      finished,
      pause: () => {},
      play: () => {},
      reverse: () => {},
      get time() { return done ? durationMs : elapsedMs; },
      set time(_ms: number) {},
      get speed() { return rate; },
      set speed(_v: number) {},
    };
  }

  lastNow = driver.scheduler.now();
  const tick = (now: number): void => {
    handle = null;
    if (done || !playing) return;
    elapsedMs += (now - lastNow) * rate;
    lastNow = now;
    // Boundaries are rate-aware: a reversed motion parked at the top by a time
    // jump must travel back, not complete forwards; a frozen rate (speed 0)
    // reaches neither and keeps sampling its held position.
    if (rate > 0 && elapsedMs >= durationMs) {
      // Mark done before the callbacks: onUpdate or onComplete may call stop(),
      // which must not resolve `finished` or cancel a frame twice.
      finishAt(to, 1);
      return;
    }
    if (rate < 0 && elapsedMs <= 0) {
      // The reversed finish: the motion arrived at `from`, which is a completion
      // like any other — the promise resolves and onComplete fires.
      finishAt(from, 0);
      return;
    }
    const progress = elapsedMs / durationMs;
    onUpdate?.(sample(progress), progress);
    // onUpdate may have stopped or paused the motion; do not extend its life.
    if (done || !playing) return;
    handle = driver.scheduler.request(tick);
  };

  handle = driver.scheduler.request(tick);

  return {
    get done() {
      return done;
    },
    stop,
    finished,
    pause,
    play,
    reverse,
    get time() {
      // elapsedMs overshoots the boundary on the finishing tick and dips below
      // zero on a reversed finish; clamping reports the boundary it landed on.
      // After stop() it is simply where the motion was interrupted.
      return Math.min(Math.max(elapsedMs, 0), durationMs);
    },
    set time(ms: number) {
      if (done || !Number.isFinite(ms)) return;
      elapsedMs = Math.min(Math.max(ms, 0), durationMs);
      // A jump renders now, not on the next tick: scrubbing a paused motion has
      // to move the value or the control feels dead. The scheduled tick still
      // owns completion — setting time to the end while paused does not finish.
      const progress = elapsedMs / durationMs;
      onUpdate?.(sample(progress), progress);
    },
    get speed() {
      return rate;
    },
    set speed(value: number) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`animate speed must be finite, received ${value}`);
      }
      rate = value;
    },
  };
}
