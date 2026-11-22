// Composing several motions in time.
//
// animate() runs one motion. Everything above it — a carousel's slides, the gaps
// a sortable list opens, a stack of toasts — wants the same three shapes: many at
// once, one after another, or the same motion repeated with a growing offset. The
// hand-rolled Promise.all version works until reduced motion and cancellation have
// to be handled at every call site, which is why this module owns the pattern.
//
// The clock is still the only source of time: a stagger delay is a target
// timestamp on the injected Scheduler, never a setTimeout. A test that advances a
// manual scheduler by 32ms sees the second step start exactly then, and the same
// code in a browser starts it on the first animation frame at or after that
// timestamp. Steps whose delay is zero start synchronously, the same way a
// zero-length animate() completes synchronously: asking a manual scheduler for a
// frame before anything can happen would make "start the first step now" a
// two-argument problem at every call site.
//
// Rejected alternatives:
// - setTimeout for the delay: untestable without fake timers, drifts against the
//   animation clock, and keeps firing after the tab is hidden.
// - Promise.all over animate() at each call site: it surfaces the first rejection
//   without letting the other steps settle, and every caller re-implements the
//   reduced-motion branch.
// - A cancellation handle on stagger/sequence/parallel: a step that has started
//   owns its own animation and is stopped by the caller, so orchestration-level
//   cancellation would be a second, competing stop path. tween takes an
//   AbortSignal because it owns its motion outright and has a last value to keep.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Animation, Driver } from "./animate";
import { animate } from "./animate";
import type { Scheduler } from "./clock";
import { linear, type Easing } from "./easing";

/**
 * One unit of orchestration: a motion started by a function. Returning a promise
 * means "I am still running"; resolving means "I settled"; rejecting is a failure
 * the orchestrator reports after the contract in question allows it to stop or
 * settle.
 */
export type Step = () => Promise<void> | void;

/** Where a stagger starts: the first step, the last, or the middle and outwards. */
export type StaggerFrom = "start" | "end" | "center";

/**
 * Options every orchestrator accepts, so a caller can build one options value and
 * hand it to any of them. `scheduler` is the clock the orchestration runs on;
 * `reducedMotion` drops any delays the orchestrator would otherwise insert.
 */
export interface OrchestrationOptions {
  /** The clock time is read from. Nothing in this module schedules a timer. */
  readonly scheduler: Scheduler;
  /** True when the user asked the OS to reduce motion, checked when the run starts. */
  readonly reducedMotion?: boolean;
}

/** Options for {@link stagger}: a delay between consecutive step starts. */
export interface StaggerOptions extends OrchestrationOptions {
  /** Milliseconds between consecutive starts. Must be finite and >= 0. */
  readonly delayMs: number;
  /** Which step starts first. Defaults to `"start"`. */
  readonly from?: StaggerFrom;
}

/** {@link sequence} has no delay of its own, but takes the shared options shape. */
export type SequenceOptions = OrchestrationOptions;

/** {@link parallel} starts everything at once, but takes the shared options shape. */
export type ParallelOptions = OrchestrationOptions;

/** Default duration for a tween when the caller does not supply one. */
const DEFAULT_TWEEN_DURATION_MS = 300;

/** Options for {@link tween}. */
export interface TweenOptions {
  /** Total duration in milliseconds. Defaults to 300. */
  readonly durationMs?: number;
  /** Curve applied to progress. Defaults to {@link linear}. */
  readonly easing?: Easing;
  /** Called once per frame with the sampled value and its 0..1 progress. */
  readonly onUpdate?: (value: number, progress: number) => void;
  /**
   * Cancels the tween. It resolves with the last value it reached, not the target:
   * the caller interrupted the motion on purpose and will set its own value.
   */
  readonly signal?: AbortSignal;
}

function requireFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`tween ${name} must be finite, received ${value}`);
  }
}

/**
 * Tweens a plain number from `from` to `to` over the driver's clock, resolving
 * with the value it ended on.
 *
 * The target is reported exactly, not a float hair short of it, and the promise
 * never rejects: an interrupted tween is a normal outcome. Reduced motion resolves
 * synchronously with `to`; a zero duration does the same.
 */
export function tween(
  driver: Driver,
  from: number,
  to: number,
  options: TweenOptions = {},
): Promise<number> {
  requireFinite("from", from);
  requireFinite("to", to);
  const durationMs = options.durationMs ?? DEFAULT_TWEEN_DURATION_MS;
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError(`tween durationMs must be finite and >= 0, received ${durationMs}`);
  }
  const easing = options.easing ?? linear;
  const { signal, onUpdate } = options;

  // An already-cancelled tween never starts a frame: its last value is the start
  // value, because no frame has run to move it.
  if (signal?.aborted) return Promise.resolve(from);

  return new Promise<number>((resolve) => {
    let last = from;
    let settled = false;
    let stopRequested = false;
    let animation: Animation | null = null;

    function finish(value: number): void {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", cancelled);
      resolve(value);
    }

    function cancelled(): void {
      stopRequested = true;
      animation?.stop();
      finish(last);
    }

    signal?.addEventListener("abort", cancelled, { once: true });

    animation = animate({
      from,
      to,
      driver,
      easing,
      durationMs,
      onUpdate: (value, progress) => {
        // tween's contract is numeric; animate() widened its callback for text
        // endpoints, and this call site's from/to are numbers, so the guard is
        // the type narrowing, not a runtime branch that ever fires.
        if (typeof value !== "number") return;
        last = value;
        onUpdate?.(value, progress);
      },
      onComplete: () => finish(to),
    });

    // A signal can fire from inside the first onUpdate under reduced motion,
    // before animate() has returned its handle. The request is remembered and
    // applied here rather than silently dropped.
    if (stopRequested) animation.stop();
  });
}

/**
 * Runs the steps with `delayMs` between their starts, in the order `from`
 * selects, and resolves once every step has settled.
 *
 * Failures are aggregated like Promise.allSettled: the first step to fail decides
 * the rejection, but the earlier rejection is reported only after the other steps
 * settle, so a caller's cleanup never races a still-running motion. That is the
 * difference from a sequence, which stops at the first failure instead.
 */
export function stagger(steps: readonly Step[], options: StaggerOptions): Promise<void> {
  const { scheduler, delayMs, from = "start", reducedMotion = false } = options;
  requireDelay(delayMs);
  requireFrom(from);
  return runConcurrently(steps, delaysFor(steps.length, delayMs, from, reducedMotion), scheduler);
}

/**
 * Runs the steps strictly one after another: step N+1 is started only after step N
 * resolved. Resolves when the last step settles; the first failure stops the run
 * and rejects with that error, so no later step starts after a failure.
 *
 * The scheduler stays in the shared options shape, but a sequence has no delay of
 * its own to measure: starting the next step in the microtask after the previous
 * one resolved is exactly "as soon as possible", and inserting a frame would add
 * 16ms of dead time per step. Reduced motion is therefore a no-op here — there is
 * no delay to drop — which is why the caller sees the same order either way.
 */
export function sequence(steps: readonly Step[], options: SequenceOptions): Promise<void> {
  void options;
  return runInOrder(steps);
}

/**
 * Starts every step in the same tick, then resolves once all of them settled.
 *
 * Failure reporting follows {@link stagger} (allSettled semantics, first error
 * wins); nothing here can be delayed, so reduced motion and the scheduler have
 * nothing to change beyond being part of the shared options shape.
 */
export function parallel(steps: readonly Step[], options: ParallelOptions): Promise<void> {
  const delays = Array.from({ length: steps.length }, () => 0);
  return runConcurrently(steps, delays, options.scheduler);
}

function requireDelay(delayMs: number): void {
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new RangeError(`stagger delayMs must be finite and >= 0, received ${delayMs}`);
  }
}

function requireFrom(from: StaggerFrom): void {
  if (from !== "start" && from !== "end" && from !== "center") {
    throw new RangeError(
      `stagger from must be "start", "end" or "center", received ${String(from)}`,
    );
  }
}

/**
 * Start delay per step, indexed like the steps array. `from` decides the origin:
 * "start" counts up from the first step, "end" counts up from the last, "center"
 * measures the distance from the middle, so the middle starts first and the ends
 * last. Equal delays start in array order, which keeps the run deterministic.
 */
function delaysFor(
  count: number,
  delayMs: number,
  from: StaggerFrom,
  reducedMotion: boolean,
): number[] {
  const delays = Array.from<number>({ length: count });
  for (let index = 0; index < count; index += 1) {
    if (reducedMotion) {
      delays[index] = 0;
      continue;
    }
    let offset: number;
    if (from === "end") offset = count - 1 - index;
    else if (from === "center") offset = Math.abs(index - (count - 1) / 2);
    else offset = index;
    delays[index] = offset * delayMs;
  }
  return delays;
}

/**
 * Starts a callback once the scheduler reaches `delayMs` from now. A zero delay
 * starts synchronously; a positive one waits on real frames, because the Scheduler
 * exposes frames rather than timers. The first frame at or after the target is the
 * start, so the delay is never longer than one frame past what was asked for.
 */
function startAfter(scheduler: Scheduler, delayMs: number, start: () => void): void {
  if (delayMs <= 0) {
    start();
    return;
  }
  const startTime = scheduler.now() + delayMs;
  const wait = (now: number): void => {
    if (now >= startTime) {
      start();
      return;
    }
    scheduler.request(wait);
  };
  scheduler.request(wait);
}

/** Runs every step at its own delay and settles when the last one has settled. */
function runConcurrently(
  steps: readonly Step[],
  delays: readonly number[],
  scheduler: Scheduler,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const total = steps.length;
    if (total === 0) {
      resolve();
      return;
    }

    let settled = 0;
    let failed = false;
    let failure: unknown;

    const finishIfSettled = (): void => {
      if (settled < total) return;
      if (failed) reject(failure);
      else resolve();
    };

    const succeeded = (): void => {
      settled += 1;
      finishIfSettled();
    };

    const failedWith = (error: unknown): void => {
      // First failure wins the rejection; the rest still have to settle before it
      // is reported, so no step is abandoned mid-flight.
      if (!failed) {
        failed = true;
        failure = error;
      }
      settled += 1;
      finishIfSettled();
    };

    steps.forEach((step, index) => {
      startAfter(scheduler, delays[index] ?? 0, () => {
        let result: Promise<void> | void;
        try {
          result = step();
        } catch (error) {
          failedWith(error);
          return;
        }
        void Promise.resolve(result).then(succeeded, failedWith);
      });
    });
  });
}

/** Runs the steps in order, awaiting each one before the next starts. */
async function runInOrder(steps: readonly Step[]): Promise<void> {
  for (const step of steps) {
    // Deliberately not caught: a swallowed rejection would let the next step start
    // after a failure, which is the one thing a sequence must not do.
    await step();
  }
}
