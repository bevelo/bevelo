// Mount/unmount coordination for elements that animate out.
//
// The usual approach waits for `transitionend` to unmount an exiting element. That
// event never arrives when the transition is cancelled, when the tab is in the
// background, or when a parent is `display: none` — so the element leaks. Here the
// exit is a timed motion on the injected clock: presence decides when the element
// may be unmounted, and `phase` tells the renderer which class or transition to
// apply. Nothing here reads the DOM.
//
// The state is one number, `progress` (0 hidden, 1 shown), plus a target. That is
// what makes reversal cheap and correct: there is no "current motion" to unwind,
// only a current position.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { animate, type Animation, type Driver } from "./animate";
import { linear } from "./easing";

/** Where the element is in its mount cycle. */
export type PresencePhase = "entering" | "entered" | "exiting" | "exited";

/** Options for {@link createPresence}. Durations are milliseconds. */
export interface PresenceOptions {
  /** Clock and reduced-motion policy. */
  readonly driver: Driver;
  /** Duration of a full enter or exit, used for the direction that has no override. */
  readonly duration: number;
  /** Overrides `duration` for entering. */
  readonly enter?: number;
  /** Overrides `duration` for exiting. */
  readonly exit?: number;
}

/**
 * The renderer's view of presence.
 *
 * `present` is what "keep the element mounted" keys on: it turns true on `set(true)`
 * and only turns false when the exit motion has finished, so the element survives
 * its own exit animation. `phase` is the CSS/serialization signal.
 */
export interface Presence {
  readonly phase: PresencePhase;
  readonly present: boolean;
  /** Idempotent: a repeated call for the current target does nothing. */
  set(present: boolean): void;
  /** Stops any motion and returns to `exited`. Terminal: later `set` calls are ignored. */
  dispose(): void;
}

function requireDuration(name: string, value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`presence ${name} must be a finite number >= 0, received ${value}`);
  }
  return value;
}

/**
 * Creates the mount/unmount coordinator for one element.
 *
 * Starts `exited` and unmounted; a renderer mounts it by calling `set(true)`.
 * A `set` during the opposite motion reverses from the current position and scales
 * the duration to the distance left, which keeps the speed continuous through the
 * turn. Rejected: restarting at the full duration, which makes the element visibly
 * stall at the moment the user changes their mind.
 */
export function createPresence(options: PresenceOptions): Presence {
  const { driver } = options;
  const fallback = requireDuration("duration", options.duration);
  const enterMs = requireDuration("enter", options.enter ?? fallback);
  const exitMs = requireDuration("exit", options.exit ?? fallback);

  let phase: PresencePhase = "exited";
  let mounted = false;
  let progress = 0;
  let animation: Animation | null = null;
  let disposed = false;

  const settle = (entering: boolean): void => {
    phase = entering ? "entered" : "exited";
    mounted = entering;
    progress = entering ? 1 : 0;
  };

  const start = (entering: boolean, fullDurationMs: number): void => {
    animation?.stop();
    animation = null;
    phase = entering ? "entering" : "exiting";
    // Stays true while exiting; that is the entire point of the module.
    mounted = true;

    const target = entering ? 1 : 0;
    const remaining = Math.abs(target - progress);
    if (remaining === 0) {
      settle(entering);
      return;
    }

    const next = animate({
      from: progress,
      to: target,
      // Linear because presence tracks *time*, not the visual curve. The renderer's
      // CSS transition supplies the easing; easing here too would compound it.
      easing: linear,
      durationMs: fullDurationMs * remaining,
      driver,
      onUpdate: (value) => {
        // progress is a 0..1 number here: this motion's endpoints are numbers.
        if (typeof value === "number") progress = value;
      },
      onComplete: () => {
        animation = null;
        settle(entering);
      },
    });
    // A reduced-motion or zero-length motion completes inside animate(), so the
    // callback above has already run and there is nothing to hold on to.
    animation = next.done ? null : next;
  };

  return {
    get phase() {
      return phase;
    },
    get present() {
      return mounted;
    },
    set(nextPresent: boolean): void {
      if (disposed) return;
      if (nextPresent) {
        if (phase === "entering" || phase === "entered") return;
        start(true, enterMs);
        return;
      }
      if (phase === "exiting" || phase === "exited") return;
      start(false, exitMs);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      animation?.stop();
      animation = null;
      progress = 0;
      phase = "exited";
      mounted = false;
    },
  };
}
