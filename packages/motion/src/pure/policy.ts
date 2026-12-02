// Policy resolution: the one place that knows the defaults (a transform travels on
// a spring, a colour on a tween) and the one place that turns a user-facing policy
// into something that builds segments.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { delaySegment, repeatSegment } from "./decorators";
import { DEFAULT_TWEEN_MS, inertiaSegment, instantSegment, keyframesSegment, springSegment, tweenSegment } from "./segment";
import type { Policy, PolicyKind, PropertyRole, ResolvedPolicy, Segment, SegmentInput, TimingOverrides } from "./types";

/**
 * True when the value is already resolved: something that builds segments, not a
 * description of one.
 *
 * `"build" in value` is enough for the compiler, but a policy can arrive from a
 * host's config object or from JSON, where the union the types promise is not
 * enforced; checking the function keeps a stray `build: true` from turning into a
 * crash two frames later.
 */
function isResolvedPolicy(candidate: Policy | ResolvedPolicy): candidate is ResolvedPolicy {
  return "build" in candidate && typeof candidate.build === "function";
}

/**
 * Names a policy's kind for an error message.
 *
 * A function rather than `policy.type` inline because the exhaustive switch narrows
 * `policy` to `never` in its default clause, and a `never` cannot be read from; a
 * `Policy` parameter is where the runtime value (which may be anything) gets its
 * type back without a cast.
 */
function kindName(policy: Policy): string {
  return String(policy.type);
}

/**
 * The timing modifiers a policy carries, if any: delay before the first play,
 * repeats after it. Read structurally rather than per-kind so every policy
 * type gets the same fields for free.
 */
function timingOf(policy: Policy): TimingOverrides {
  return {
    ...("delayMs" in policy && policy.delayMs !== undefined ? { delayMs: policy.delayMs } : {}),
    ...("repeat" in policy && policy.repeat !== undefined ? { repeat: policy.repeat } : {}),
    ...("repeatType" in policy && policy.repeatType !== undefined ? { repeatType: policy.repeatType } : {}),
    ...("repeatDelayMs" in policy && policy.repeatDelayMs !== undefined ? { repeatDelayMs: policy.repeatDelayMs } : {}),
  };
}

/** Folds a policy's timing modifiers into the segment its kind builds. */
function withTiming(build: (input: SegmentInput) => Segment, timing: ReturnType<typeof timingOf>) {
  return (input: SegmentInput): Segment => {
    let segment = build(input);
    // Repeat inside, delay outside: the wait happens once before the whole
    // repeated motion, and the gap between reps is the repeat's own concern.
    if (timing.repeat !== undefined && timing.repeat !== 0) {
      segment = repeatSegment(segment, {
        count: timing.repeat,
        ...(timing.repeatType === undefined ? {} : { type: timing.repeatType }),
        ...(timing.repeatDelayMs === undefined ? {} : { gapMs: timing.repeatDelayMs }),
      });
    }
    const delayMs = typeof timing.delayMs === "function" ? timing.delayMs() : timing.delayMs;
    if (delayMs !== undefined) segment = delaySegment(segment, delayMs);
    return segment;
  };
}

/** Wraps one policy in its segment factory. One switch, one case per policy kind. */
function factoryFor(policy: Policy): ResolvedPolicy {
  const timing = timingOf(policy);
  const timed = (build: (input: SegmentInput) => Segment): ((input: SegmentInput) => Segment) =>
    withTiming(build, timing);
  switch (policy.type) {
    case "spring":
      return {
        kind: "spring",
        ...(policy.restDistance === undefined ? {} : { restDistance: policy.restDistance }),
        build: timed((input) => springSegment(policy, input)),
      };
    case "tween":
      return { kind: "tween", build: timed((input) => tweenSegment(policy, input)) };
    case "keyframes":
      return { kind: "keyframes", build: timed((input) => keyframesSegment(policy, input)) };
    case "inertia":
      return { kind: "inertia", build: timed((input) => inertiaSegment(policy, input)) };
    case "instant":
      return { kind: "instant", build: timed((input) => instantSegment(input)) };
    default:
      // The switch is exhaustive over `Policy`, and this clause exists for the same
      // reason as the function check above: a policy read from JSON has no union.
      // Rejected alternative: falling off the end, which returns `undefined` here and
      // fails somewhere that no longer knows where the policy came from.
      throw new TypeError(`unknown policy kind "${kindName(policy)}"`);
  }
}

/**
 * Resolves a policy once. An already-resolved policy is returned as it is, so a
 * caller can resolve at setup and pass the result down — including a policy that
 * was resolved for a *different* role: it was resolved deliberately, and
 * re-resolving it against this property's role would quietly replace the caller's
 * choice with a default. No policy means the default for the property's role.
 *
 * `timing` is stage-level orchestration timing (a staggered entrance, say): it
 * wraps whatever the policy resolves to — including the role default, which a
 * transition bag alone could never reach because it carries no kind. Delay
 * composes additively with the policy's own delayMs, which is what "parent delay
 * plus own delay" means; the other fields only apply when the policy did not
 * name them.
 */
export function resolvePolicy(
  policy?: Policy | ResolvedPolicy,
  role?: PropertyRole,
  timing?: TimingOverrides,
): ResolvedPolicy {
  const resolved =
    policy !== undefined
      ? isResolvedPolicy(policy)
        ? policy
        : factoryFor(policy)
      : factoryFor(defaultPolicy(role ?? "other"));
  if (timing === undefined) return resolved;
  const hasTiming =
    timing.delayMs !== undefined ||
    timing.repeat !== undefined ||
    timing.repeatType !== undefined ||
    timing.repeatDelayMs !== undefined;
  if (!hasTiming) return resolved;
  return {
    kind: resolved.kind,
    ...(resolved.restDistance === undefined ? {} : { restDistance: resolved.restDistance }),
    build: withTiming(resolved.build, timing),
  };
}

/**
 * The tween every role without a better idea gets: 300 ms on the curve CSS calls
 * `ease`.
 *
 * Written as data — a duration and four bezier numbers — not as `DEFAULT_EASE`.
 * A policy is meant to be inspectable, comparable and serialisable; a function
 * reference is none of those. A fresh object per call, so a caller that mutates
 * what it was handed cannot corrupt another property's default.
 */
function defaultTween(): Policy {
  return { type: "tween", durationMs: DEFAULT_TWEEN_MS, ease: [0.25, 0.1, 0.35, 1] };
}

/**
 * The policy a property gets when nothing says otherwise.
 *
 * The numbers are the ones that make a component kit feel right: a transform on a
 * spring stiff enough to feel attached, a scale slightly stiffer (a scale that
 * overshoots reads as a mistake, not as bounce), and everything else on the house
 * tween.
 */
export function defaultPolicy(role: PropertyRole): Policy {
  switch (role) {
    case "transform":
      return { type: "spring", stiffness: 500, damping: 25 };
    case "scale":
      return { type: "spring", stiffness: 550, damping: 30 };
    case "opacity":
    case "color":
    case "other":
      return defaultTween();
    default: {
      // Roles are a closed union in the types, but the value can come from a host's
      // config; an unknown role gets the general default rather than `undefined`
      // leaking into a caller that trusted the return type.
      return defaultTween();
    }
  }
}

/** The kinds a resolved policy can be, for diagnostics. */
export const POLICY_KINDS: readonly PolicyKind[] = ["spring", "tween", "keyframes", "inertia", "instant"];

export type { Policy, PropertyRole, ResolvedPolicy };
