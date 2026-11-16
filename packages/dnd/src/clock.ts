// Time is an input, like the driver in every other package: a sensor that read
// performance.now() itself could not be replayed, so its delay and long-press
// tests would depend on how fast the test machine ran.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** The only way this package reads the time. Injected, never imported as a global. */
export interface Clock {
  /** Milliseconds on an arbitrary origin; only differences are meaningful. */
  now(): number;
}

/**
 * The real clock, for the DOM binding and for applications.
 *
 * performance.now() is preferred because it does not jump when the system clock
 * is corrected mid-drag; Date.now() is the fallback for hosts (older SSR
 * runtimes) that define neither. Nothing above the binding layer calls this.
 */
export const systemClock: Clock = {
  now(): number {
    if (typeof performance !== "undefined") return performance.now();
    return Date.now();
  },
};
