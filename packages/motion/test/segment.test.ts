import { describe, expect, it } from "vite-plus/test";
import { cubicBezier, easeIn, easeOut, linear } from "../src/easing";
import { solveSpring } from "../src/spring";
import {
  DEFAULT_EASE,
  DEFAULT_TWEEN_MS,
  inertiaSegment,
  instantSegment,
  keyframesSegment,
  resolveEase,
  springSegment,
  tweenSegment,
} from "../src/pure/segment";
import type { EaseName, InertiaPolicy, Segment, SegmentInput } from "../src/pure/types";

const UP: SegmentInput = { from: 0, to: 100, velocity: 0 };

describe("springSegment", () => {
  const policy = { type: "spring", stiffness: 170, damping: 10, mass: 1 } as const;
  const input: SegmentInput = { from: 0, to: 100, velocity: -120 };

  it("is the solver's value and velocity, sampled in milliseconds", () => {
    const solution = solveSpring({ stiffness: 170, damping: 10, mass: 1, from: 0, to: 100, velocity: -120 });
    const segment = springSegment(policy, input);
    // The expected values come from the solver itself, not a table of numbers copied out of one
    // run: this asserts the unit conversion (ms in, units/s out) and nothing else.
    for (const milliseconds of [0, 100, 300, 700]) {
      expect(segment.at(milliseconds).value).toBe(solution.at(milliseconds / 1000));
      expect(segment.at(milliseconds).velocity).toBe(solution.velocityAt(milliseconds / 1000));
    }
  });

  it("takes durationMs from the solver's own settling time", () => {
    const solution = solveSpring({ stiffness: 170, damping: 10, mass: 1, from: 0, to: 100, velocity: -120 });
    const segment = springSegment(policy, input);
    expect(segment.durationMs).toBe(solution.duration() * 1000);
    expect(segment.done(segment.durationMs)).toBe(true);
    expect(segment.done(segment.durationMs - 1)).toBe(false);
  });

  it("lets an initial velocity change the first sample in its own direction", () => {
    const rest = springSegment({ type: "spring", stiffness: 500, damping: 25 }, UP);
    const pushed = springSegment({ type: "spring", stiffness: 500, damping: 25 }, { ...UP, velocity: 400 });
    const dragged = springSegment({ type: "spring", stiffness: 500, damping: 25 }, { ...UP, velocity: -400 });
    expect(pushed.at(50).value).toBeGreaterThan(rest.at(50).value);
    expect(dragged.at(50).value).toBeLessThan(rest.at(50).value);
  });

  it("clamps sampling to its own span", () => {
    const segment = springSegment(policy, input);
    expect(segment.at(-500)).toEqual(segment.at(0));
    expect(segment.at(0).value).toBe(input.from);
    expect(segment.at(Number.NaN)).toEqual(segment.at(0));
    expect(segment.at(segment.durationMs + 10_000)).toEqual(segment.at(segment.durationMs));
    expect(segment.done(segment.durationMs + 1)).toBe(true);
  });

  it("ends early when the policy names loose rest thresholds", () => {
    const defaulted = springSegment({ type: "spring", stiffness: 170, damping: 10 }, UP);
    const settled = springSegment(
      { type: "spring", stiffness: 170, damping: 10, restDistance: 0.5, restVelocity: 10 },
      UP,
    );
    expect(settled.durationMs).toBeLessThan(defaulted.durationMs);
    const last = settled.at(settled.durationMs);
    expect(Math.abs(last.value - UP.to)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(last.velocity)).toBeLessThanOrEqual(10);
  });

  it("honours each rest threshold on its own", () => {
    // solveSpring.duration(epsilon) uses one epsilon for position and velocity, so
    // the two rest thresholds are applied here with the real predicate; a single
    // one must already shorten the segment rather than being ignored.
    const defaulted = springSegment({ type: "spring", stiffness: 170, damping: 10 }, UP);
    const byDistance = springSegment({ type: "spring", stiffness: 170, damping: 10, restDistance: 0.5 }, UP);
    const byVelocity = springSegment({ type: "spring", stiffness: 170, damping: 10, restVelocity: 10 }, UP);
    expect(byDistance.durationMs).toBeLessThan(defaulted.durationMs);
    expect(byVelocity.durationMs).toBeLessThan(defaulted.durationMs);
    expect(Math.abs(byDistance.at(byDistance.durationMs).value - UP.to)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(byVelocity.at(byVelocity.durationMs).velocity)).toBeLessThanOrEqual(10);

    // An underdamped spring with restDistance only must not cut off on its first target crossing while still swinging.
    const raw = solveSpring({ stiffness: 170, damping: 10, mass: 1, from: UP.from, to: UP.to, velocity: 0 });
    const omegaD = Math.sqrt(170) * Math.sqrt(1 - (10 / (2 * Math.sqrt(170))) ** 2);
    const lookaheadMs = (Math.PI / (2 * omegaD)) * 1000;
    expect(Math.abs(raw.at((byDistance.durationMs + lookaheadMs) / 1000) - UP.to)).toBeLessThanOrEqual(0.51);
  });

  it("runs longer when the thresholds are tighter than the solver's default", () => {
    const defaulted = springSegment({ type: "spring", stiffness: 170, damping: 10 }, UP);
    const precise = springSegment(
      { type: "spring", stiffness: 170, damping: 10, restDistance: 1e-6, restVelocity: 1e-6 },
      UP,
    );
    expect(precise.durationMs).toBeGreaterThan(defaulted.durationMs);
  });

  it("rejects a rest threshold that can never be met", () => {
    expect(() => springSegment({ type: "spring", restDistance: 0 }, UP)).toThrow(RangeError);
    expect(() => springSegment({ type: "spring", restDistance: -1 }, UP)).toThrow(RangeError);
    expect(() => springSegment({ type: "spring", restVelocity: Number.NaN }, UP)).toThrow(RangeError);
    // The physics still throws for itself.
    expect(() => springSegment({ type: "spring", stiffness: 0 }, UP)).toThrow(RangeError);
  });
});

describe("tweenSegment", () => {
  const linearTween = tweenSegment({ type: "tween", durationMs: 200, ease: "linear" }, { from: 10, to: 30, velocity: 0 });

  it("interpolates start, middle and end", () => {
    expect(linearTween.at(0).value).toBe(10);
    expect(linearTween.at(100).value).toBe(20);
    expect(linearTween.at(200).value).toBe(30);
    expect(linearTween.done(199)).toBe(false);
    expect(linearTween.done(200)).toBe(true);
  });

  it("reports the exact slope of a linear ease, at every sample", () => {
    const slope = (30 - 10) / (200 / 1000);
    for (const milliseconds of [0, 37, 100, 200, 5000]) {
      expect(linearTween.at(milliseconds).velocity).toBe(slope);
    }
  });

  it("defaults to the house duration and curve", () => {
    const segment = tweenSegment({ type: "tween" }, { from: 10, to: 30, velocity: 0 });
    expect(segment.durationMs).toBe(DEFAULT_TWEEN_MS);
    expect(segment.at(150).value).toBe(10 + (30 - 10) * DEFAULT_EASE(0.5));
    expect(segment.at(DEFAULT_TWEEN_MS).value).toBe(30);
  });

  it("takes velocity from a central difference for a curved ease", () => {
    const segment = tweenSegment({ type: "tween", durationMs: 400, ease: "easeOut" }, { from: 0, to: 100, velocity: 0 });
    const valueAt = (milliseconds: number): number => 100 * easeOut(Math.min(1, Math.max(0, milliseconds / 400)));
    const expected = (valueAt(101) - valueAt(99)) / ((2 * 1) / 1000);
    expect(segment.at(100).velocity).toBeCloseTo(expected, 9);
    expect(segment.at(100).value).toBe(100 * easeOut(0.25));
  });

  it("is instant when the duration is zero", () => {
    const segment = tweenSegment({ type: "tween", durationMs: 0 }, { from: 5, to: 9, velocity: 0 });
    expect(segment.durationMs).toBe(0);
    expect(segment.done(0)).toBe(true);
    expect(segment.at(0)).toEqual({ value: 9, velocity: 0 });
    expect(segment.at(1000)).toEqual({ value: 9, velocity: 0 });
  });
});

describe("resolveEase", () => {
  it("resolves the named curves to the shared easing module", () => {
    expect(resolveEase("linear")).toBe(linear);
    expect(resolveEase(undefined)).toBe(DEFAULT_EASE);
    const reference = cubicBezier(0.25, 0.1, 0.35, 1);
    const fromTuple = resolveEase([0.25, 0.1, 0.35, 1]);
    const fromFunction = resolveEase(cubicBezier(0.25, 0.1, 0.35, 1));
    for (const progress of [0.1, 0.5, 0.9]) {
      expect(fromTuple(progress)).toBeCloseTo(reference(progress), 12);
      expect(fromFunction(progress)).toBeCloseTo(reference(progress), 12);
    }
  });

  it("uses a function as it is", () => {
    const curve = (progress: number): number => progress * progress;
    expect(resolveEase(curve)).toBe(curve);
  });

  it("rejects a per-segment easing list outside keyframes and an unknown name", () => {
    expect(() => resolveEase(["linear", "easeIn"])).toThrow(TypeError);
    // A four-number array is a bezier even when the caller meant a list; that is the
    // documented resolution of the ambiguity.
    expect(() => resolveEase(["linear", "easeIn", "easeOut", "linear"])).toThrow(TypeError);
    // A name that came from JSON is not in the union; the cast is how a test writes
    // that down without widening the public type.
    expect(() => resolveEase("springy" as EaseName)).toThrow(TypeError);
  });
});

describe("keyframesSegment", () => {
  it("spreads the stops evenly when no times are given", () => {
    const segment = keyframesSegment({ type: "keyframes", values: [0, 10, 5] }, UP);
    expect(segment.durationMs).toBe(DEFAULT_TWEEN_MS);
    expect(segment.at(0).value).toBe(0);
    expect(segment.at(75).value).toBe(5);
    expect(segment.at(150).value).toBe(10);
    expect(segment.at(300).value).toBe(5);
  });

  it("honours explicit times, including a hold before the first stop", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 10, 0], times: [0, 0.25, 1], durationMs: 400 },
      UP,
    );
    expect(segment.at(100).value).toBe(10);
    expect(segment.at(50).value).toBe(5);
    expect(segment.at(400).value).toBe(0);

    const delayed = keyframesSegment({ type: "keyframes", values: [3, 9], times: [0.2, 1], durationMs: 100 }, UP);
    expect(delayed.at(10).value).toBe(3);
    expect(delayed.at(60).value).toBe(6);
    expect(delayed.at(10).velocity).toBe(0);
  });

  it("eases each segment with its own curve", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 10, 20], times: [0, 0.5, 1], ease: ["linear", "easeIn"], durationMs: 1000 },
      UP,
    );
    // Second segment at local 0.5: easeIn(0.5) = 0.25 -> 10 + 10 * 0.25.
    expect(segment.at(750).value).toBe(12.5);
    // First segment stays linear: local 0.5 -> 5.
    expect(segment.at(250).value).toBe(5);
  });

  it("applies a single easing to every segment", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 10, 20], times: [0, 0.5, 1], ease: "easeIn", durationMs: 1000 },
      UP,
    );
    expect(segment.at(250).value).toBe(0 + 10 * easeIn(0.5));
    expect(segment.at(750).value).toBe(10 + 10 * easeIn(0.5));
  });

  it("owns its endpoints instead of taking them from the input", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [5, 15], durationMs: 100 },
      { from: 999, to: -999, velocity: 0 },
    );
    expect(segment.at(0).value).toBe(5);
    expect(segment.at(100).value).toBe(15);
  });

  it("lands a single value in one write", () => {
    const segment = keyframesSegment({ type: "keyframes", values: [7] }, UP);
    expect(segment.durationMs).toBe(0);
    expect(segment.done(0)).toBe(true);
    expect(segment.at(0)).toEqual({ value: 7, velocity: 0 });
    expect(segment.at(500)).toEqual({ value: 7, velocity: 0 });
  });

  it("gives linear segments their exact chord slope", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 100, 50], times: [0, 0.5, 1], durationMs: 1000 },
      UP,
    );
    expect(segment.at(250).velocity).toBe(200);
    expect(segment.at(750).velocity).toBe(-100);
  });

  it("takes velocity from a central difference on an eased segment", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 100], times: [0, 1], ease: "easeIn", durationMs: 1000 },
      UP,
    );
    const valueAt = (milliseconds: number): number => 100 * easeIn(Math.min(1, Math.max(0, milliseconds / 1000)));
    const expected = (valueAt(501) - valueAt(499)) / ((2 * 1) / 1000);
    expect(segment.at(500).value).toBe(25);
    expect(segment.at(500).velocity).toBeCloseTo(expected, 9);
  });

  it("clamps past its end", () => {
    const segment = keyframesSegment({ type: "keyframes", values: [5, 15], durationMs: 100 }, UP);
    expect(segment.at(1000)).toEqual(segment.at(100));
    expect(segment.done(100)).toBe(true);
    expect(segment.done(99)).toBe(false);
  });

  it("uses Motion's fallback for mismatched times and cycles extra easings", () => {
    const segment = keyframesSegment({
      type: "keyframes",
      values: [0, 100],
      times: [0, 0.1, 0.9, 1],
      ease: ["linear", "easeIn", "easeOut"],
      durationMs: 100,
    }, UP);
    expect(segment.at(50).value).toBe(50);
  });

  it("rejects malformed lists loudly", () => {
    expect(() => keyframesSegment({ type: "keyframes", values: [] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, Number.NaN] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, 1], times: [0.5, 0.5] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, 1], times: [0, 0.5] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, 1], times: [-0.1, 1] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, 1], times: [0, 1.5] }, UP)).toThrow(RangeError);
    expect(() => keyframesSegment({ type: "keyframes", values: [0, 1, 2], ease: [] }, UP)).toThrow(RangeError);
  });
});

describe("inertiaSegment", () => {
  it("approaches its asymptote monotonically", () => {
    const segment = inertiaSegment({ type: "inertia", power: 1, timeConstant: 500 }, { from: 0, to: -5000, velocity: 1000 });
    // power 1, timeConstant 500ms: the value approaches 0 + 1000 * 0.5 = 500.
    let previous = segment.at(0).value;
    expect(previous).toBe(0);
    for (let milliseconds = 20; milliseconds <= segment.durationMs; milliseconds += 20) {
      const value = segment.at(milliseconds).value;
      expect(value).toBeGreaterThan(previous);
      expect(value).toBeLessThan(500);
      previous = value;
    }
    // `to` is ignored: a released value has no target, and the segment above was given
    // one deliberately to prove it does not snap to it.
    expect(segment.at(segment.durationMs).value).toBeCloseTo(499.5, 1);
  });

  it("defaults to the documented decay shape", () => {
    const velocity = 1000;
    const segment = inertiaSegment({ type: "inertia" }, { from: 0, to: 0, velocity });
    // power 0.8, timeConstant 750ms: x(t) = v0 * power * tau * (1 - e^(-t/tau)).
    const expected = velocity * 0.8 * 0.75 * (1 - Math.exp(-0.1 / 0.75));
    expect(segment.at(100).value).toBeCloseTo(expected, 12);
    expect(segment.at(100).velocity).toBeCloseTo(velocity * 0.8 * Math.exp(-0.1 / 0.75), 12);
  });

  it("bounces off a maximum without crossing it", () => {
    const segment = inertiaSegment(
      { type: "inertia", power: 1, timeConstant: 500, max: 40 },
      { from: 0, to: 0, velocity: 1200 },
    );
    let lowest = 0;
    for (let milliseconds = 0; milliseconds <= segment.durationMs; milliseconds += 10) {
      const value = segment.at(milliseconds).value;
      expect(value).toBeLessThanOrEqual(40 + 1e-9);
      lowest = Math.min(lowest, value);
    }
    // It hit the wall and came back: the overshoot is the bounce, and it stays inside
    // the bounds because the wall is a hard clamp.
    expect(lowest).toBeLessThan(20);
    expect(segment.at(50).velocity).toBeLessThan(0);
    expect(Math.abs(segment.at(segment.durationMs).value - 40)).toBeLessThan(1);
  });

  it("bounces off a minimum without crossing it", () => {
    const segment = inertiaSegment(
      { type: "inertia", power: 1, timeConstant: 500, min: -40 },
      { from: 0, to: 0, velocity: -1200 },
    );
    let highest = 0;
    for (let milliseconds = 0; milliseconds <= segment.durationMs; milliseconds += 10) {
      const value = segment.at(milliseconds).value;
      expect(value).toBeGreaterThanOrEqual(-40 - 1e-9);
      highest = Math.max(highest, value);
    }
    expect(highest).toBeGreaterThan(-20);
    expect(segment.at(50).velocity).toBeGreaterThan(0);
  });

  it("clamps a release that starts outside its bounds", () => {
    const policy: InertiaPolicy = { type: "inertia", power: 1, timeConstant: 500, max: 50 };
    const segment = inertiaSegment(policy, { from: 100, to: 0, velocity: 1000 });
    expect(segment.at(0).value).toBe(50);
    expect(segment.done(segment.durationMs)).toBe(true);
    expect(Number.isFinite(segment.durationMs)).toBe(true);
  });

  it("has a finite duration and stops at its end", () => {
    const segment = inertiaSegment({ type: "inertia" }, { from: 0, to: 0, velocity: 400 });
    expect(Number.isFinite(segment.durationMs)).toBe(true);
    expect(segment.durationMs).toBeGreaterThan(0);
    expect(segment.done(segment.durationMs)).toBe(true);
    expect(segment.done(segment.durationMs - 1)).toBe(false);
    expect(segment.at(segment.durationMs + 5000)).toEqual(segment.at(segment.durationMs));
  });

  it("is already at rest with no release velocity", () => {
    const segment = inertiaSegment({ type: "inertia" }, { from: 5, to: 0, velocity: 0 });
    expect(segment.durationMs).toBe(0);
    expect(segment.at(0)).toEqual({ value: 5, velocity: 0 });
  });

  it("rejects a decay it cannot compute", () => {
    expect(() => inertiaSegment({ type: "inertia", timeConstant: 0 }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", timeConstant: Number.NaN }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", power: Number.NaN }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", power: -1 }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", min: 10, max: 0 }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", bounceStiffness: 0 }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia" }, { from: Number.NaN, to: 0, velocity: 1 })).toThrow(RangeError);
  });
});

describe("instantSegment", () => {
  const segment: Segment = instantSegment({ from: 10, to: 20, velocity: 500 });

  it("lands on the target in one write", () => {
    expect(segment.durationMs).toBe(0);
    expect(segment.at(0)).toEqual({ value: 20, velocity: 0 });
    expect(segment.at(10_000)).toEqual({ value: 20, velocity: 0 });
    expect(segment.done(0)).toBe(true);
  });
});

describe("segment fallbacks", () => {
  it("uses a four-number bezier as one easing for every keyframes segment", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 100], durationMs: 1000, ease: [0.25, 0.1, 0.35, 1] },
      UP,
    );
    expect(segment.at(300).value).toBe(100 * cubicBezier(0.25, 0.1, 0.35, 1)(0.3));
  });

  it("resolves a bezier tuple inside a per-segment easing list", () => {
    const segment = keyframesSegment(
      { type: "keyframes", values: [0, 10, 20], times: [0, 0.5, 1], durationMs: 1000, ease: ["linear", [0.25, 0.1, 0.35, 1]] },
      UP,
    );
    expect(segment.at(250).value).toBe(5);
    expect(segment.at(750).value).toBe(10 + 10 * cubicBezier(0.25, 0.1, 0.35, 1)(0.5));
  });

  it("uses a function easing as it is for every keyframes segment", () => {
    const curve = (progress: number): number => progress ** 3;
    const segment = keyframesSegment({ type: "keyframes", values: [0, 100], durationMs: 1000, ease: curve }, UP);
    expect(segment.at(250).value).toBe(100 * curve(0.25));
  });

  it("makes a negative tween duration instant rather than running backwards", () => {
    const segment = tweenSegment({ type: "tween", durationMs: -50 }, { from: 0, to: 10, velocity: 0 });
    expect(segment.durationMs).toBe(0);
    expect(segment.at(0)).toEqual({ value: 10, velocity: 0 });
  });

  it("lands a zero-duration keyframes list on its last value", () => {
    const segment = keyframesSegment({ type: "keyframes", values: [1, 2, 3], durationMs: 0 }, UP);
    expect(segment.durationMs).toBe(0);
    expect(segment.at(0)).toEqual({ value: 3, velocity: 0 });
  });

  it("never bounces when the decay cannot reach the bound", () => {
    const segment = inertiaSegment(
      { type: "inertia", power: 1, timeConstant: 500, max: 1000 },
      { from: 0, to: 0, velocity: 100 },
    );
    // power 1, timeConstant 500ms, velocity 100: the decay tops out at 50, so the
    // bound is never reached and there is no impact to model.
    expect(segment.at(50).velocity).toBeGreaterThan(0);
    // The segment stops within the rest distance of its asymptote (0.5 units).
    expect(Math.abs(segment.at(segment.durationMs).value - 50)).toBeLessThanOrEqual(0.5);
    expect(segment.at(segment.durationMs).value).toBeLessThan(1000);
  });

  it("rejects bounds and bounce parameters it cannot use", () => {
    expect(() => inertiaSegment({ type: "inertia", max: Number.NaN }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", min: Number.POSITIVE_INFINITY }, UP)).toThrow(RangeError);
    expect(() => inertiaSegment({ type: "inertia", bounceDamping: 0 }, UP)).toThrow(RangeError);
  });
});
