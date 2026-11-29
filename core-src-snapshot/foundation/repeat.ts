// The repeat clock: how long to wait between ticks of a held press.
//
// A repeat is a schedule, not a decision — but the schedule is the part a
// test can pin without a browser, so it lives here as values. The press
// fires once immediately; `repeatDelay` answers the wait before each later
// tick, counting repeats already delivered so an accelerating plan speeds
// up like a native stepper.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

/** How a held press ticks. */
export interface RepeatPlan {
  /** Milliseconds held before the first repeat fires. */
  readonly delay: number;
  /** Milliseconds between repeats before acceleration. */
  readonly interval: number;
  /** Multiplier applied to the interval per repeat; below 1 speeds up. @default 1 */
  readonly accelerate?: number;
  /** Floor for the computed interval. @default 0 */
  readonly minInterval?: number;
}

/**
 * The wait before repeat number `fired + 1`: `fired` counts repeats already
 * delivered, so 0 answers `delay` (the pause before the first repeat) and
 * each later count scales `interval` by `accelerate`.
 */
export function repeatDelay(plan: RepeatPlan, fired: number): number {
  if (fired <= 0) {
    return plan.delay;
  }
  const factor = plan.accelerate ?? 1;
  const interval = plan.interval * Math.pow(factor, fired - 1);
  return Math.max(plan.minInterval ?? 0, interval);
}
