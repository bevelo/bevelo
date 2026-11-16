// One animation loop, driven by an injected scheduler.
//
// The loop owns exactly one piece of state (the start timestamp) and derives
// everything else from it: value = f(elapsed). That is why stopping is cheap and
// why nothing drifts — there is no accumulating integration step to get out of
// sync with the clock.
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

  const completeNow = (): void => {
    done = true;
    onUpdate?.(to, 1);
    onComplete?.();
    resolveFinished();
  };

  if (durationMs <= 0 || driver.reducedMotion()) {
    completeNow();
    return { get done() { return done; }, stop: () => {}, finished };
  }

  const start = driver.scheduler.now();
  const tick = (now: number): void => {
    handle = null;
    if (done) return;
    const elapsed = Math.max(0, now - start);
    const progress = Math.min(elapsed / durationMs, 1);
    if (progress >= 1) {
      // Mark done before the callbacks: onUpdate or onComplete may call stop(),
      // which must not resolve `finished` or cancel a frame twice.
      done = true;
      onUpdate?.(to, 1);
      onComplete?.();
      resolveFinished();
      return;
    }
    onUpdate?.(sample(progress), progress);
    // onUpdate may have stopped the motion; do not extend its life by a frame.
    if (done) return;
    handle = driver.scheduler.request(tick);
  };

  handle = driver.scheduler.request(tick);

  return {
    get done() {
      return done;
    },
    stop,
    finished,
  };
}
