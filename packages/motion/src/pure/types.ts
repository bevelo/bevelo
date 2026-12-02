// The pure half of the motion engine: what a segment is, and what a policy resolves
// to. No DOM, no clock: a segment is a closed-form function of elapsed time, which is
// what makes interruption exact (sample the function) and acceleration possible (hand
// the function to the browser).
//
// Rejected alternative: the animation itself as the unit (Motion's
// AnimationPlaybackControls). An animation owns a frame subscription and callbacks, so
// it cannot be handed to WAAPI, cannot be sampled twice, and has to be cancelled and
// re-created to be interrupted. A segment is data.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Easing } from "../easing";

/** A segment's value and velocity at one instant. */
export interface Evaluated {
  /** The value, in the property's own units. */
  readonly value: number;
  /** Units per second. */
  readonly velocity: number;
}

/** One closed-form piece of motion. */
export interface Segment {
  readonly durationMs: number;
  /** Sample at `elapsedMs` since the segment started. Clamped to its own bounds. */
  at(elapsedMs: number): Evaluated;
  /** True once `elapsedMs` is at or past `durationMs`. */
  done(elapsedMs: number): boolean;
}

/** The names a policy may use instead of an easing function. */
export type EaseName =
  | "linear" | "easeIn" | "easeOut" | "easeInOut" | "easeOutCubic"
  | "easeInOutCubic" | "easeOutQuint" | "easeOutExpo" | "easeOutBack"
  | "easeEnter" | "easeExit" | "easeMove" | "easeEmphasis" | "easePop" | "easeSpringSettle";

/** An easing: a named one, four bezier numbers, a function, or one per keyframe segment. */
export type Ease =
  | Easing
  | readonly [number, number, number, number]
  | EaseName
  | readonly (Easing | EaseName | readonly [number, number, number, number])[];

/** How a repeated segment alternates: restart, or play backwards on odd reps. */
export type RepeatType = "loop" | "reverse" | "mirror";

/**
 * Timing modifiers every policy accepts, independent of its kind: wait before
 * travelling, and travel again. They live on the policy rather than the
 * transition bag because the policy is what builds the segment — the
 * decorators (pure/decorators.ts) fold them into the same closed form.
 */
export interface SegmentTiming {
  /** Milliseconds to hold the start value before the motion begins. */
  readonly delayMs?: number;
  /** Extra plays after the first: repeat 2 is three traversals. */
  readonly repeat?: number;
  readonly repeatType?: RepeatType;
  /** Rest between repetitions, in milliseconds. */
  readonly repeatDelayMs?: number;
}

/** A physical spring. `velocity` is in units per second and is the initial velocity. */
export interface TimingOverrides extends Omit<SegmentTiming, "delayMs"> {
  readonly delayMs?: number | (() => number);
}

export interface SpringPolicy extends SegmentTiming {
  readonly type: "spring";
  readonly stiffness?: number;
  readonly damping?: number;
  readonly mass?: number;
  /** Initial velocity, in units per second. */
  readonly velocity?: number;
  /** Distance below which the spring is considered at rest, in the property's units. */
  readonly restDistance?: number;
  /** Velocity below which the spring is considered at rest, in units per second. */
  readonly restVelocity?: number;
}

/** A curve over a fixed duration. */
export interface TweenPolicy extends SegmentTiming {
  readonly type: "tween";
  readonly durationMs?: number;
  readonly ease?: Ease;
}

/** An explicit list of values, with optional times and per-segment easing. */
export interface KeyframesPolicy extends SegmentTiming {
  readonly type: "keyframes";
  readonly values: readonly number[];
  /** Normalised 0..1 stops, same length as `values`. Defaults to an even spread. */
  readonly times?: readonly number[];
  readonly ease?: Ease;
  readonly durationMs?: number;
}

/** A released value with momentum: drag release, a fling, a flick. */
export interface InertiaPolicy extends SegmentTiming {
  readonly type: "inertia";
  readonly power?: number;
  readonly timeConstant?: number;
  /** Bounds the value bounces against, when given. */
  readonly min?: number;
  readonly max?: number;
  readonly bounceStiffness?: number;
  readonly bounceDamping?: number;
}

/** Lands in one write. Reduced motion's positional path, and an explicit "no animation". */
export interface InstantPolicy extends SegmentTiming {
  readonly type: "instant";
}

/** How a track gets from one value to another. */
export type Policy = SpringPolicy | TweenPolicy | KeyframesPolicy | InertiaPolicy | InstantPolicy;

/** A policy's kind, for diagnostics and for the selected default. */
export type PolicyKind = Policy["type"];

/** Everything a segment builder needs: where it is, where it goes, how fast it is already moving. */
export interface SegmentInput {
  readonly from: number;
  readonly to: number;
  /** Units per second at the moment the segment starts. */
  readonly velocity: number;
}

/** A policy resolved once, into something that builds segments. */
export type SegmentFactory = (input: SegmentInput) => Segment;

/** The result of resolving a policy: its kind, and the factory. */
export interface ResolvedPolicy {
  readonly kind: PolicyKind;
  readonly build: SegmentFactory;
  readonly restDistance?: number;
}

/** Which family a property belongs to, which decides its default policy. */
export type PropertyRole = "transform" | "scale" | "opacity" | "color" | "other";

/** A value after parsing: what the interpolator and the writer need to know. */
export type ParsedValue =
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "unit"; readonly value: number; readonly unit: string }
  | { readonly kind: "color"; readonly r: number; readonly g: number; readonly b: number; readonly a: number }
  /** Several animatable numbers inside one string, e.g. "0px 4px rgba(0,0,0,.2)". */
  | { readonly kind: "complex"; readonly format: (values: readonly number[]) => string; readonly values: readonly number[] }
  /** Not interpolatable; the target wins at the end of the segment. */
  | { readonly kind: "opaque"; readonly text: string };
