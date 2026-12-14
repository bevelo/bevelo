// Segment builders: one per policy kind. A segment is a closed-form function of
// elapsed time, so it can be sampled (interruption), handed to the browser
// (acceleration) and asserted in a test (a plain number at a plain time).
//
// Units: `elapsedMs` in milliseconds, `velocity` in units per second, easing input
// and output normalised 0..1. The maths modules next door are seconds-based; the
// conversion happens here once.
//
// @experimental — may change in any minor release.

import {
  cubicBezier,
  easeEmphasis,
  easeEnter,
  easeExit,
  easeIn,
  easeInOut,
  easeInOutCubic,
  easeMove,
  easeOut,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuint,
  easePop,
  easeSpringSettle,
  linear,
  type Easing,
} from "../easing";
import { sampleValidatedFrames, type Keyframe } from "../keyframes";
import { DEFAULT_SPRING, solveSpring, type SpringConfig, type SpringSolution } from "../spring";
import type {
  Ease,
  EaseName,
  Evaluated,
  InertiaPolicy,
  KeyframesPolicy,
  Segment,
  SegmentInput,
  SpringPolicy,
  TweenPolicy,
} from "./types";

/** Duration a tween uses when the policy does not give one. */
export const DEFAULT_TWEEN_MS = 300;

/** The default curve: the same one the CSS `ease` keyword approximates, and what an unspecified tween runs on. */
export const DEFAULT_EASE = cubicBezier(0.25, 0.1, 0.35, 1);

/** One easing inside a per-segment easing list. */
type EaseEntry = Easing | EaseName | readonly [number, number, number, number];

/**
 * The named easings a policy may use, resolved once.
 *
 * The curves themselves are imported from `../easing` rather than re-declared
 * here: two copies of a closed form drift the moment one of them is tuned, and a
 * named easing means exactly the curve of that name everywhere in the package.
 */
const NAMED_EASES: Readonly<Record<EaseName, Easing>> = {
  linear,
  easeIn,
  easeOut,
  easeInOut,
  easeOutCubic,
  easeInOutCubic,
  easeOutQuint,
  easeOutExpo,
  easeOutBack,
  easeEnter,
  easeExit,
  easeMove,
  easeEmphasis,
  easePop,
  easeSpringSettle,
};

/** True for a four-number tuple: a cubic bezier, never a per-segment list. */
function isBezierTuple(candidate: readonly unknown[]): candidate is readonly [number, number, number, number] {
  return candidate.length === 4 && candidate.every((entry) => typeof entry === "number");
}

/**
 * Resolves one easing entry: a function, a named curve, or a four-number bezier.
 *
 * The branch is on the runtime type because a policy can arrive from JSON, where
 * the union `Ease` promises at compile time is not enforced.
 */
function resolveEaseEntry(entry: EaseEntry): Easing {
  if (typeof entry === "function") return entry;
  if (typeof entry === "string") {
    const named = NAMED_EASES[entry];
    if (named === undefined) throw new TypeError(`unknown easing "${entry}"`);
    return named;
  }
  return cubicBezier(entry[0], entry[1], entry[2], entry[3]);
}

/**
 * Turns a policy's easing into a function.
 *
 * A four-number array is a cubic bezier. A function is used as it is. A named
 * easing is looked up. An *array of easings* is only meaningful for keyframes
 * (one per segment), so it is rejected here rather than silently using the first.
 */
export function resolveEase(ease?: Ease): Easing {
  if (ease === undefined) return DEFAULT_EASE;
  if (typeof ease === "function") return ease;
  if (typeof ease === "string") return resolveEaseEntry(ease);
  // The tuple test is the type predicate rather than `Array.isArray`: TS does not
  // remove a *readonly* array from a union on Array.isArray, and the predicate both
  // narrows the type and is the runtime check the two array forms need anyway.
  if (isBezierTuple(ease)) return cubicBezier(ease[0], ease[1], ease[2], ease[3]);
  throw new TypeError("a per-segment easing array is only valid on a keyframes policy");
}

/** Clamps a sample time into the segment's own span. */
function clampProgress(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return elapsedMs >= 1 ? 1 : elapsedMs;
}

/**
 * Clamps a sample time into `0..durationMs`.
 *
 * A segment sampled past its own end must report the end state, not keep
 * travelling: the track's next segment starts from `(value, velocity)` here, and a
 * spring sampled one frame late would hand over a value it will never show.
 */
function clampElapsed(elapsedMs: number, durationMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return elapsedMs >= durationMs ? durationMs : elapsedMs;
}

function requireFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite, received ${value}`);
}

function requirePositive(name: string, value: number): void {
  requireFinite(name, value);
  if (value <= 0) throw new RangeError(`${name} must be greater than 0, received ${value}`);
}

/** Reads a table entry the validators have already proved exists; a throw here is a broken invariant, not user input. */
function entryAt<T>(table: readonly T[], index: number): T {
  const entry = table[index];
  if (entry === undefined) throw new RangeError(`keyframes table is missing entry ${index}`);
  return entry;
}

function isSpringPointSettled(
  solution: SpringSolution,
  restingValue: number,
  distance: number | undefined,
  velocity: number | undefined,
  seconds: number,
): boolean {
  if (distance !== undefined && Math.abs(solution.at(seconds) - restingValue) > distance) return false;
  if (velocity !== undefined && Math.abs(solution.velocityAt(seconds)) > velocity) return false;
  return true;
}

function isSpringSettled(
  solution: SpringSolution,
  restingValue: number,
  distance: number | undefined,
  velocity: number | undefined,
  lookahead: number,
  seconds: number,
): boolean {
  if (!isSpringPointSettled(solution, restingValue, distance, velocity, seconds)) return false;
  if (lookahead > 0 && !isSpringPointSettled(solution, restingValue, distance, velocity, seconds + lookahead)) return false;
  return true;
}

/**
 * The first time a spring stays inside its rest thresholds across a quarter
 * oscillation lookahead so an underdamped crossing or velocity peak never stops early.
 */
function settleSeconds(
  solution: SpringSolution,
  restingValue: number,
  distance: number | undefined,
  velocity: number | undefined,
  lookahead: number,
): number {
  const canSettleAtZero =
    distance === undefined || velocity !== undefined || Math.abs(solution.velocityAt(0)) <= 1e-6;
  if (canSettleAtZero && isSpringSettled(solution, restingValue, distance, velocity, lookahead, 0)) return 0;

  let horizon = 0.1;
  let guard = 0;
  while (!isSpringSettled(solution, restingValue, distance, velocity, lookahead, horizon) && guard < 64) {
    horizon *= 2;
    guard += 1;
  }
  const samples = 1024;
  const step = horizon / samples;
  let previous = 0;
  for (let index = 1; index <= samples; index += 1) {
    const seconds = index * step;
    if (isSpringSettled(solution, restingValue, distance, velocity, lookahead, seconds)) {
      let low = previous;
      let high = seconds;
      for (let iteration = 0; iteration < 60; iteration += 1) {
        const mid = (low + high) / 2;
        if (isSpringSettled(solution, restingValue, distance, velocity, lookahead, mid)) high = mid;
        else low = mid;
      }
      return high;
    }
    previous = seconds;
  }
  return horizon;
}

function dampedFrequency(stiffness: number, damping: number, mass: number): number {
  const discriminant = damping * damping - 4 * mass * stiffness;
  const criticalScale = Math.max(1, damping * damping, 4 * mass * stiffness);
  if (discriminant >= -1e-12 * criticalScale) return 0;
  const omega = Math.sqrt(stiffness / mass);
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  return omega * Math.sqrt(1 - ratio * ratio);
}

/**
 * A spring segment. `from`/`to`/`velocity` come from the input; the physics from
 * the policy.
 *
 * `durationMs` is the solver's own settling time, unless the policy names rest
 * thresholds, in which case the segment ends as soon as both are met — which is
 * what makes a spring *feel* settled at 0.5 px rather than only when its velocity
 * has decayed to the solver's default 1e-3 units per second.
 */
export function springSegment(policy: SpringPolicy, input: SegmentInput): Segment {
  const distance = policy.restDistance;
  const velocity = policy.restVelocity;
  if (distance !== undefined) requirePositive("spring restDistance", distance);
  if (velocity !== undefined) requirePositive("spring restVelocity", velocity);

  const config: {
    stiffness?: number;
    damping?: number;
    mass?: number;
    from: number;
    to: number;
    velocity: number;
  } = {
    from: input.from,
    to: input.to,
    velocity: input.velocity !== 0 ? input.velocity : (policy.velocity ?? 0),
  };
  // Assigned conditionally rather than with `stiffness: policy.stiffness`:
  // exactOptionalPropertyTypes treats an explicit `undefined` as a different thing
  // from an absent key, and the solver's own defaults are the absent-key path.
  if (policy.stiffness !== undefined) config.stiffness = policy.stiffness;
  if (policy.damping !== undefined) config.damping = policy.damping;
  if (policy.mass !== undefined) config.mass = policy.mass;

  const solution = solveSpring(config satisfies SpringConfig);
  const omegaD = dampedFrequency(
    config.stiffness ?? DEFAULT_SPRING.stiffness,
    config.damping ?? DEFAULT_SPRING.damping,
    config.mass ?? DEFAULT_SPRING.mass,
  );
  const lookahead = omegaD > 0 ? Math.PI / (2 * omegaD) : 0;
  const durationMs =
    (distance === undefined && velocity === undefined
      ? solution.duration()
      : settleSeconds(solution, input.to, distance, velocity, lookahead)) * 1000;

  return {
    durationMs,
    at(elapsedMs: number): Evaluated {
      const seconds = clampElapsed(elapsedMs, durationMs) / 1000;
      return { value: solution.at(seconds), velocity: solution.velocityAt(seconds) };
    },
    done(elapsedMs: number): boolean {
      return elapsedMs >= durationMs;
    },
  };
}

/** A tween segment: an ease over a duration, both with defaults. */
export function tweenSegment(policy: TweenPolicy, input: SegmentInput): Segment {
  const rawDuration = policy.durationMs ?? DEFAULT_TWEEN_MS;
  const durationMs = Number.isFinite(rawDuration) ? Math.max(0, rawDuration) : 0;
  const ease = resolveEase(policy.ease);
  const { from, to } = input;
  if (durationMs === 0) return instantSegment(input);
  const durationSeconds = durationMs / 1000;
  // Reference identity with the imported curve: an inline `(p) => p` is a different
  // function and takes the numeric path. Comparing sampled outputs would be guesswork
  // (a curve can pass through two points and still bend between them).
  const isLinear = ease === linear;
  const stepMs = Math.min(1, durationMs * 0.25);

  return {
    durationMs,
    at(elapsedMs: number): Evaluated {
      const clamped = clampElapsed(elapsedMs, durationMs);
      const progress = clampProgress(clamped / durationMs);
      const value = from + (to - from) * ease(progress);
      if (isLinear) {
        // Analytic, and exact at every progress: the slope of a straight line is the
        // same everywhere, including exactly at the end, where a central difference
        // would read half a slope because one of its samples is clamped.
        return { value, velocity: (to - from) / durationSeconds };
      }
      const left = Math.max(0, clamped - stepMs);
      const right = Math.min(durationMs, clamped + stepMs);
      const spanSeconds = (right - left) / 1000;
      if (spanSeconds <= 0) return { value, velocity: 0 };
      const before = ease(clampProgress(left / durationMs));
      const after = ease(clampProgress(right / durationMs));
      return { value, velocity: ((after - before) * (to - from)) / spanSeconds };
    },
    done(elapsedMs: number): boolean {
      return elapsedMs >= durationMs;
    },
  };
}

/** Normalised stops for a keyframes policy: explicit, or an even spread from 0 to 1. */
function resolveTimes(times: readonly number[] | undefined, count: number): readonly number[] {
  if (times === undefined) {
    return Array.from({ length: count }, (_, index) => index / (count - 1));
  }
  if (times.length !== count) {
    return Array.from({ length: count }, (_, index) => index / (count - 1));
  }
  let previous = Number.NEGATIVE_INFINITY;
  for (const time of times) {
    if (!Number.isFinite(time) || time < 0 || time > 1) {
      throw new RangeError(`keyframe time must be within 0..1, received ${time}`);
    }
    if (time <= previous) throw new RangeError("keyframe times must increase strictly");
    previous = time;
  }
  const lastTime = entryAt(times, count - 1);
  // sampleFrames (and the segment's own progress axis) require the list to end at
  // 1. A first stop after 0 is allowed: it is how a keyframes list holds a value
  // before it starts moving.
  if (lastTime !== 1) {
    throw new RangeError(`the last keyframe time must be 1, received ${lastTime}`);
  }
  return times;
}

/**
 * One easing per segment.
 *
 * A single easing applies to every segment; an array gives one per segment. The
 * ambiguity with a four-number bezier is resolved in favour of the bezier: a
 * four-entry easing list would have to be written as four names/functions anyway
 * (numbers are not easings), so `[0.25, 0.1, 0.35, 1]` can only mean a curve.
 */
function resolveSegmentEases(ease: Ease | undefined, segmentCount: number): readonly Easing[] {
  if (ease === undefined) {
    // Linear, not DEFAULT_EASE: a multi-stop list is already hand-tuned, and
    // easing every segment with the CSS curve would bend it twice.
    return Array.from({ length: segmentCount }, () => linear);
  }
  if (typeof ease === "function") return Array.from({ length: segmentCount }, () => ease);
  if (typeof ease === "string") {
    const named = resolveEaseEntry(ease);
    return Array.from({ length: segmentCount }, () => named);
  }
  if (!isBezierTuple(ease)) {
    if (ease.length === 0) throw new RangeError("keyframes needs at least one easing");
    return Array.from({ length: segmentCount }, (_, index) => resolveEaseEntry(ease[index % ease.length]!));
  }
  const bezier = cubicBezier(ease[0], ease[1], ease[2], ease[3]);
  return Array.from({ length: segmentCount }, () => bezier);
}

/**
 * Index of the segment `progress` falls in, or -1 while holding before the first
 * stop. A stop's own time belongs to the segment *leaving* it (right-continuous),
 * so an interruption exactly on a stop inherits the slope it is about to follow.
 */
function activeSegment(times: readonly number[], progress: number): number {
  for (let index = times.length - 2; index >= 0; index -= 1) {
    if (progress >= entryAt(times, index)) return index;
  }
  return -1;
}

/**
 * A keyframe segment: N values with times and per-segment easing.
 *
 * The first and last values replace `input.from`/`input.to`: a keyframes policy
 * owns its endpoints, and `input` only says when the segment starts. Rejected
 * alternative — blending the input endpoints with the list — makes the same policy
 * describe different motion depending on what segment ran before it, which is
 * exactly the ambiguity a policy is supposed to remove.
 */
export function keyframesSegment(policy: KeyframesPolicy, input: SegmentInput): Segment {
  // `input` is named for the SegmentFactory signature only: the policy owns its
  // endpoints (see below), so there is nothing in the input to read.
  void input;
  const values = policy.values;
  // Emptiness is checked through the indexed reads so the empty case narrows the
  // element type for the rest of the function instead of needing an assertion.
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) {
    throw new RangeError("a keyframes policy needs at least one value");
  }
  for (const value of values) requireFinite("keyframe value", value);
  if (values.length === 1) {
    // One value is not a curve: nothing travels and there are no segments to ease,
    // so it lands in one write. Rejected alternative: stretching a single stop over
    // a duration, which is indistinguishable from instant except for the frames it
    // spends pretending to animate.
    return instantSegment({ from: first, to: first, velocity: 0 });
  }

  const rawDuration = policy.durationMs ?? DEFAULT_TWEEN_MS;
  const durationMs = Number.isFinite(rawDuration) ? Math.max(0, rawDuration) : 0;
  if (durationMs === 0) return instantSegment({ from: first, to: last, velocity: 0 });

  const times = resolveTimes(policy.times, values.length);
  const easings = resolveSegmentEases(policy.ease, values.length - 1);
  const frames: readonly Keyframe[] = values.map((value, index) => {
    const at = entryAt(times, index);
    // The last frame's easing is never used — there is no segment after it — so the
    // per-segment list has one entry fewer than the frame list and the final frame
    // deliberately has none.
    const easing = easings[index];
    return easing === undefined ? { at, value } : { at, value, easing };
  });
  const durationSeconds = durationMs / 1000;
  const stepMs = Math.min(1, durationMs * 0.25);

  return {
    durationMs,
    at(elapsedMs: number): Evaluated {
      const clamped = clampElapsed(elapsedMs, durationMs);
      const progress = clampProgress(clamped / durationMs);
      const value = sampleValidatedFrames(frames, progress);
      const index = activeSegment(times, progress);
      if (index < 0) return { value, velocity: 0 };
      const easing = entryAt(easings, index);
      if (easing === linear) {
        // Analytic: on a linear segment the slope is the chord slope, whatever the
        // sample time, so no extra evaluations are needed.
        const start = entryAt(times, index);
        const end = entryAt(times, index + 1);
        const startValue = entryAt(values, index);
        const endValue = entryAt(values, index + 1);
        return { value, velocity: (endValue - startValue) / ((end - start) * durationSeconds) };
      }
      const left = Math.max(0, clamped - stepMs);
      const right = Math.min(durationMs, clamped + stepMs);
      const spanSeconds = (right - left) / 1000;
      if (spanSeconds <= 0) return { value, velocity: 0 };
      const before = sampleValidatedFrames(frames, clampProgress(left / durationMs));
      const after = sampleValidatedFrames(frames, clampProgress(right / durationMs));
      return { value, velocity: (after - before) / spanSeconds };
    },
    done(elapsedMs: number): boolean {
      return elapsedMs >= durationMs;
    },
  };
}

/** A released fling's time constant, in milliseconds. */
const DEFAULT_INERTIA_TIME_CONSTANT_MS = 750;
/** How much of the release velocity the decay starts with: the "power" of the flick. */
const DEFAULT_INERTIA_POWER = 0.8;
/** Stiffness of the spring that models a wall impact. */
const DEFAULT_BOUNCE_STIFFNESS = 500;
/** Damping of that spring: high enough to settle in a few hundred milliseconds, low enough to read as a bounce. */
const DEFAULT_BOUNCE_DAMPING = 10;
/**
 * Distance, in the property's units, from the decay's asymptote at which the
 * segment is treated as stopped.
 *
 * A distance rather than a velocity because the properties that fling (x, y,
 * scroll) are measured in pixels, and half a pixel is below what a frame can show.
 * The exponential turns it into a velocity threshold for free: the remaining travel
 * at time t is exactly `velocity * timeConstant`.
 */
const INERTIA_REST_DISTANCE = 0.5;

/**
 * An inertia segment: an exponential decay, with a bounce when bounds are given.
 *
 * Velocity decays as `v0 * e^(-t / timeConstant)` and the value approaches
 * `from + v0 * timeConstant`, which is the physical shape of a flick: fast at the
 * release, then a long tail. `to` from the input is ignored on purpose — a
 * released value has no target; asking for one is a spring.
 */
export function inertiaSegment(policy: InertiaPolicy, input: SegmentInput): Segment {
  const timeConstantMs = policy.timeConstant ?? DEFAULT_INERTIA_TIME_CONSTANT_MS;
  const power = policy.power ?? DEFAULT_INERTIA_POWER;
  requirePositive("inertia timeConstant", timeConstantMs);
  requireFinite("inertia power", power);
  if (power < 0) throw new RangeError(`inertia power must not be negative, received ${power}`);
  requireFinite("inertia from", input.from);
  requireFinite("inertia velocity", input.velocity);

  const min = policy.min;
  const max = policy.max;
  if (min !== undefined) requireFinite("inertia min", min);
  if (max !== undefined) requireFinite("inertia max", max);
  if (min !== undefined && max !== undefined && min > max) {
    throw new RangeError(`inertia min must not exceed max, received ${min} > ${max}`);
  }
  const bounceStiffness = policy.bounceStiffness ?? DEFAULT_BOUNCE_STIFFNESS;
  const bounceDamping = policy.bounceDamping ?? DEFAULT_BOUNCE_DAMPING;
  requirePositive("inertia bounceStiffness", bounceStiffness);
  requirePositive("inertia bounceDamping", bounceDamping);

  const tau = timeConstantMs / 1000;
  const launch = input.velocity * power;
  const travel = launch * tau;
  const from = input.from;

  const restVelocity = INERTIA_REST_DISTANCE / tau;
  const restSeconds =
    Math.abs(launch) <= restVelocity ? 0 : tau * Math.log(Math.abs(launch) / restVelocity);

  // The first wall in the direction of travel. The decay is one-dimensional, so
  // there is at most one (the value never comes back through it on its own).
  const wall = travel > 0 ? max : travel < 0 ? min : undefined;
  let impactSeconds = Number.POSITIVE_INFINITY;
  let bounce: SpringSolution | undefined;
  if (wall !== undefined) {
    // from + travel * (1 - e^(-t/tau)) = wall, solved for t.
    const fraction = (wall - from) / travel;
    if (fraction <= 0) {
      impactSeconds = 0;
    } else if (fraction < 1) {
      impactSeconds = -tau * Math.log(1 - fraction);
    }
    if (Number.isFinite(impactSeconds)) {
      // The bounce is an approximation, not a second solver: at the wall we anchor
      // one damped spring and let its own damping spend the energy. A real impact
      // has restitution, contact time and a second collision; the damping stands in
      // for all three and a second wall is left to the clamp above. Rejected
      // alternatives: (a) letting the decay continue through the wall, which is not
      // a bounce; (b) a two-wall collision solver, which is a physics engine inside
      // a segment builder.
      bounce = solveSpring({
        stiffness: bounceStiffness,
        damping: bounceDamping,
        mass: 1,
        from: wall,
        to: wall,
        velocity: -(launch * Math.exp(-impactSeconds / tau)),
      });
    }
  }

  const durationMs = (bounce !== undefined ? impactSeconds + bounce.duration() : restSeconds) * 1000;

  return {
    durationMs,
    at(elapsedMs: number): Evaluated {
      const seconds = clampElapsed(elapsedMs, durationMs) / 1000;
      if (bounce !== undefined && seconds >= impactSeconds) {
        const rebound = seconds - impactSeconds;
        const unclamped = bounce.at(rebound);
        let value = unclamped;
        if (min !== undefined && value < min) value = min;
        if (max !== undefined && value > max) value = max;
        return { value, velocity: value === unclamped ? bounce.velocityAt(rebound) : 0 };
      }
      const exp = Math.exp(-seconds / tau);
      const raw = from + travel * (1 - exp);
      let value = raw;
      if (min !== undefined && value < min) value = min;
      if (max !== undefined && value > max) value = max;
      return { value, velocity: value === raw ? launch * exp : 0 };
    },
    done(elapsedMs: number): boolean {
      return elapsedMs >= durationMs;
    },
  };
}

/** A segment that is already at its target. */
export function instantSegment(input: SegmentInput): Segment {
  const value = input.to;
  return {
    durationMs: 0,
    at: () => ({ value, velocity: 0 }),
    // Done at every sample, including the first: an instant segment never runs a
    // frame, so "has it finished" cannot mean "has its zero duration elapsed".
    done: () => true,
  };
}

export type { Ease, Evaluated, Segment };
