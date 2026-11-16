// Policy resolution: the one place that knows the defaults (a transform travels on
// a spring, a colour on a tween) and the one place that turns a user-facing policy
// into something that builds segments.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { DEFAULT_TWEEN_MS, inertiaSegment, instantSegment, keyframesSegment, springSegment, tweenSegment } from "./segment";
import type { Policy, PolicyKind, PropertyRole, ResolvedPolicy } from "./types";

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

/** Wraps one policy in its segment factory. One switch, one case per policy kind. */
function factoryFor(policy: Policy): ResolvedPolicy {
  switch (policy.type) {
    case "spring":
      return { kind: "spring", build: (input) => springSegment(policy, input) };
    case "tween":
      return { kind: "tween", build: (input) => tweenSegment(policy, input) };
    case "keyframes":
      return { kind: "keyframes", build: (input) => keyframesSegment(policy, input) };
    case "inertia":
      return { kind: "inertia", build: (input) => inertiaSegment(policy, input) };
    case "instant":
      return { kind: "instant", build: (input) => instantSegment(input) };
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
 */
export function resolvePolicy(policy?: Policy | ResolvedPolicy, role?: PropertyRole): ResolvedPolicy {
  if (policy !== undefined) {
    return isResolvedPolicy(policy) ? policy : factoryFor(policy);
  }
  return factoryFor(defaultPolicy(role ?? "other"));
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
