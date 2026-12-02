// Segment decorators: wait before travelling, and travel again.
//
// A segment is a closed form of elapsed time, so "delay" and "repeat" are not
// new motion — they are the same function sampled on a shifted or folded clock.
// That is the whole trick: a repeated spring keeps its exact physics (the fold
// happens on elapsed, before the spring ever sees it), a delayed tween holds
// its start value with zero velocity, and interruption still samples one
// function rather than replaying a timeline.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Evaluated, RepeatType, Segment } from "./types";

export type { RepeatType };

export interface RepeatOptions {
  /** Extra plays after the first: repeat 2 is three traversals. */
  readonly count: number;
  readonly type?: RepeatType;
  /** Rest between repetitions, in milliseconds. The first play has no lead-in gap. */
  readonly gapMs?: number;
}

const clampElapsed = (elapsedMs: number): number => Math.max(0, elapsedMs);

/**
 * Holds the segment's start value — with zero velocity — until `delayMs` has
 * passed, then plays the inner segment untouched.
 *
 * Velocity is zero during the wait on purpose: a spring's `at(0)` reports its
 * launch velocity, and a value that is not moving yet must not claim one —
 * the track's continuity math would inherit a velocity the element never had.
 */
export function delaySegment(inner: Segment, delayMs: number): Segment {
  if (!Number.isFinite(delayMs) || delayMs <= 0) return inner;
  const start: Evaluated = { value: inner.at(0).value, velocity: 0 };
  const totalMs = delayMs + inner.durationMs;
  return {
    durationMs: totalMs,
    at: (elapsedMs) => {
      const elapsed = clampElapsed(elapsedMs);
      return elapsed < delayMs ? start : inner.at(elapsed - delayMs);
    },
    done: (elapsedMs) => clampElapsed(elapsedMs) >= totalMs,
  };
}

/**
 * Plays the segment `count` extra times.
 *
 * - loop: every rep restarts from the segment's start — the value jumps back.
 * - reverse/mirror: odd reps play the segment backwards (elapsed folded through
 *   `duration - t`, velocity negated). "mirror" is an alias: for a closed-form
 *   segment, reflecting time IS mirroring the motion.
 *
 * During `gapMs` the rep's end value holds with zero velocity. An infinite
 * count never reports done — the stage keeps sampling, which is exactly what a
 * loading pulse wants.
 */
export function repeatSegment(inner: Segment, options: RepeatOptions): Segment {
  // !(count > 0) is the one guard that catches NaN, zero and negatives while
  // letting Infinity through to the unbounded path below.
  if (!(options.count > 0)) return inner;
  const count = Math.floor(options.count);
  const innerMs = inner.durationMs;
  // An instant segment repeated is still an instant: folding a zero-length
  // cycle divides by zero, and there is no motion to alternate anyway.
  if (innerMs <= 0) return inner;
  const type = options.type ?? "loop";
  const rawGap = options.gapMs ?? 0;
  const gapMs = Number.isFinite(rawGap) ? Math.max(0, rawGap) : 0;
  const reps = count + 1;
  const totalMs = Number.isFinite(reps) ? reps * innerMs + count * gapMs : Number.POSITIVE_INFINITY;
  const cycleMs = innerMs + gapMs;

  /** Which rep `elapsed` lands in, and where inside its play+gap cycle. */
  const locate = (elapsedMs: number): { rep: number; local: number } => {
    const elapsed = clampElapsed(elapsedMs);
    if (!Number.isFinite(totalMs)) {
      const rep = Math.floor(elapsed / cycleMs);
      return { rep, local: elapsed - rep * cycleMs };
    }
    const rep = Math.min(Math.floor(elapsed / cycleMs), reps - 1);
    return { rep, local: elapsed - rep * cycleMs };
  };

  return {
    durationMs: totalMs,
    at: (elapsedMs) => {
      const { rep, local } = locate(elapsedMs);
      if (local >= innerMs) {
        // The gap: hold the rep's end value. A forward rep ends at the
        // segment's end, a backward rep at its start — the two are not the
        // same value, which is why the hold is not just inner.at(innerMs).
        const backward = type !== "loop" && rep % 2 === 1;
        const held = backward ? inner.at(0) : inner.at(innerMs);
        return { value: held.value, velocity: 0 };
      }
      if (type !== "loop" && rep % 2 === 1) {
        const mirrored = inner.at(innerMs - local);
        return { value: mirrored.value, velocity: -mirrored.velocity };
      }
      return inner.at(local);
    },
    done: (elapsedMs) => {
      if (!Number.isFinite(totalMs)) return false;
      return clampElapsed(elapsedMs) >= totalMs;
    },
  };
}
