import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_SPRING, solveSpring, springEasing, springFromDuration, type SpringConfig } from "../src/spring";
import { linear } from "../src/easing";

interface NumericConfig {
  stiffness: number;
  damping: number;
  mass: number;
  from: number;
  to: number;
  velocity: number;
}

const regimes: Array<[string, NumericConfig]> = [
  [
    "underdamped",
    { stiffness: 170, damping: 10, mass: 1, from: 0, to: 1, velocity: 3 },
  ],
  [
    "critically damped",
    { stiffness: 100, damping: 20, mass: 1, from: 40, to: 100, velocity: -20 },
  ],
  [
    "overdamped",
    { stiffness: 100, damping: 40, mass: 1, from: 0, to: 1, velocity: 2 },
  ],
];

/**
 * Independent reference: integrate m x'' + c x' + k x = 0 with RK4. Deliberately
 * the thing this package refuses to do, used only to check the closed form.
 */
function integrateNumeric(config: NumericConfig, seconds: number): number {
  const { stiffness, damping, mass, from, to, velocity } = config;
  const acceleration = (x: number, v: number): number => (-(stiffness * x) - damping * v) / mass;
  const dt = 1e-4;
  const steps = Math.round(seconds / dt);
  let x = from - to;
  let v = velocity;
  for (let step = 0; step < steps; step += 1) {
    const k1x = v;
    const k1v = acceleration(x, v);
    const k2x = v + (dt / 2) * k1v;
    const k2v = acceleration(x + (dt / 2) * k1x, v + (dt / 2) * k1v);
    const k3x = v + (dt / 2) * k2v;
    const k3v = acceleration(x + (dt / 2) * k2x, v + (dt / 2) * k2v);
    const k4x = v + dt * k3v;
    const k4v = acceleration(x + dt * k3x, v + dt * k3v);
    x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    v += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  }
  return to + x;
}

/** Numeric derivative of the analytic solution, for checking velocityAt. */
function numericSlope(config: SpringConfig, seconds: number): number {
  const solution = solveSpring(config);
  const h = 1e-6;
  return (solution.at(seconds + h) - solution.at(seconds - h)) / (2 * h);
}

describe("solveSpring", () => {
  it.each(regimes)("%s matches a numeric integration of the same ODE", (_name, config) => {
    const solution = solveSpring(config);
    for (const seconds of [0.02, 0.08, 0.2, 0.4]) {
      expect(solution.at(seconds)).toBeCloseTo(integrateNumeric(config, seconds), 6);
    }
  });

  it.each(regimes)("%s reports the initial conditions exactly", (_name, config) => {
    const solution = solveSpring(config);
    expect(solution.at(0)).toBe(config.from);
    expect(solution.velocityAt(0)).toBeCloseTo(config.velocity, 9);
  });

  it.each(regimes)("%s differentiates consistently with at()", (_name, config) => {
    const solution = solveSpring(config);
    for (const seconds of [0.1, 0.3, 0.7]) {
      expect(solution.velocityAt(seconds)).toBeCloseTo(numericSlope(config, seconds), 5);
    }
  });

  it("defaults to the documented UI spring", () => {
    expect(DEFAULT_SPRING).toEqual({
      stiffness: 170,
      damping: 26,
      mass: 1,
      from: 0,
      to: 1,
      velocity: 0,
    });
    const solution = solveSpring();
    expect(solution.at(0)).toBe(0);
    expect(solution.at(0.05)).toBeGreaterThan(0);
    expect(solution.duration()).toBeGreaterThan(0.3);
    expect(solution.duration()).toBeLessThan(1.2);
  });

  it("does not overshoot when critically damped", () => {
    const solution = solveSpring({ stiffness: 100, damping: 20, mass: 1, from: 0, to: 1 });
    let previous = solution.at(0);
    for (let index = 1; index <= 100; index += 1) {
      const value = solution.at(index * 0.02);
      expect(value).toBeLessThanOrEqual(1);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("overshoots when underdamped, which is what damping removes", () => {
    const solution = solveSpring({ stiffness: 170, damping: 5, mass: 1, from: 0, to: 1 });
    const values = Array.from({ length: 200 }, (_, index) => solution.at(index * 0.01));
    expect(Math.max(...values)).toBeGreaterThan(1.05);
  });

  it("clamps negative time to the release value", () => {
    const solution = solveSpring({ from: 5, to: 9 });
    expect(solution.at(-1)).toBe(5);
    expect(solution.velocityAt(-1)).toBe(solution.velocityAt(0));
  });

  it("returns 0 for a motion that has nowhere to go", () => {
    const solution = solveSpring({ from: 3, to: 3 });
    expect(solution.duration()).toBe(0);
    expect(solution.at(1)).toBe(3);
  });

  it("tightens the settling time as epsilon shrinks", () => {
    const solution = solveSpring();
    expect(solution.duration(0.0001)).toBeGreaterThan(solution.duration(0.01));
    expect(solution.duration(0.01)).toBeGreaterThan(0);
  });
});

describe("spring duration", () => {
  it("is the first time value and velocity are both inside epsilon", () => {
    const solution = solveSpring({ stiffness: 170, damping: 10 });
    const epsilon = 0.001;
    const settled = solution.duration(epsilon);
    expect(Math.abs(solution.at(settled) - 1)).toBeLessThanOrEqual(epsilon + 1e-9);
    expect(Math.abs(solution.velocityAt(settled))).toBeLessThanOrEqual(epsilon + 1e-9);
    // and not settle one sampled frame earlier
    expect(
      Math.abs(solution.at(settled - 0.002) - 1) <= epsilon &&
        Math.abs(solution.velocityAt(settled - 0.002)) <= epsilon,
    ).toBe(false);
  });

  it("never increases as damping rises towards critical damping", () => {
    // Beyond critical, more damping genuinely makes the spring slower, so the
    // monotone claim only holds up to c = 2 * sqrt(k * m).
    let previous = Number.POSITIVE_INFINITY;
    for (const damping of [4, 8, 12, 16, 20, 24]) {
      const duration = solveSpring({ stiffness: 170, damping }).duration();
      expect(duration).toBeLessThanOrEqual(previous);
      previous = duration;
    }
  });

  it("stays finite for a heavily overdamped spring", () => {
    const duration = solveSpring({ stiffness: 170, damping: 1000 }).duration();
    expect(Number.isFinite(duration)).toBe(true);
    expect(duration).toBeGreaterThan(0);
  });

  it("caches the answer per epsilon", () => {
    const solution = solveSpring();
    expect(solution.duration()).toBe(solution.duration());
    expect(solution.duration(0.01)).toBe(solution.duration(0.01));
  });

  it("returns 0 for an already-settled spring", () => {
    expect(solveSpring({ from: 1, to: 1, velocity: 0 }).duration()).toBe(0);
  });
});

describe("springEasing", () => {
  it("maps 0 to 0 and 1 to 1 exactly", () => {
    const easing = springEasing();
    expect(easing(0)).toBe(0);
    expect(easing(1)).toBe(1);
  });

  it("is the spring sampled over its duration", () => {
    const config: SpringConfig = { stiffness: 170, damping: 40, mass: 1 };
    const easing = springEasing(config);
    const solution = solveSpring({ ...config, from: 0, to: 1, velocity: 0 });
    const duration = solution.duration();
    for (const progress of [0.1, 0.25, 0.5, 0.8, 0.95]) {
      expect(easing(progress)).toBeCloseTo(solution.at(progress * duration), 9);
    }
  });

  it("ignores from and to, because an easing's range is fixed", () => {
    const plain = springEasing();
    const shifted = springEasing({ from: 5, to: 9 });
    for (const progress of [0.2, 0.5, 0.9]) {
      expect(shifted(progress)).toBe(plain(progress));
    }
  });

  it("is monotone for a critically damped spring", () => {
    const easing = springEasing({ stiffness: 100, damping: 20, mass: 1 });
    let previous = 0;
    for (let index = 0; index <= 100; index += 1) {
      const value = easing(index / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("agrees with linear only at the endpoints", () => {
    const easing = springEasing();
    expect(easing(0)).toBe(linear(0));
    expect(easing(1)).toBe(linear(1));
    expect(easing(0.5)).not.toBe(linear(0.5));
  });
});

describe("spring validation", () => {
  it("rejects a non-positive stiffness, mass or damping", () => {
    expect(() => solveSpring({ stiffness: 0 })).toThrow(RangeError);
    expect(() => solveSpring({ mass: -1 })).toThrow(RangeError);
    expect(() => solveSpring({ damping: 0 })).toThrow(RangeError);
  });

  it("rejects non-finite values", () => {
    expect(() => solveSpring({ stiffness: Number.NaN })).toThrow(RangeError);
    expect(() => solveSpring({ from: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => solveSpring({ velocity: Number.NaN })).toThrow(RangeError);
  });

  it("rejects a non-positive duration epsilon", () => {
    const solution = solveSpring();
    expect(() => solution.duration(0)).toThrow(RangeError);
    expect(() => solution.duration(-1)).toThrow(RangeError);
    expect(() => solution.duration(Number.NaN)).toThrow(RangeError);
  });
});

describe("springFromDuration", () => {
  it("settles in the duration it was asked for", () => {
    for (const [durationMs, bounce] of [[200, 0], [460, 0.38], [900, 0.6]] as const) {
      const config = springFromDuration(durationMs, bounce);
      const seconds = solveSpring({ ...config, from: 0, to: 1 }).duration();
      expect(seconds * 1000).toBeGreaterThan(durationMs * 0.9);
      expect(seconds * 1000).toBeLessThan(durationMs * 1.1);
    }
  });

  it("overshoots more as bounce rises", () => {
    const peak = (bounce: number): number => {
      const solution = solveSpring({ ...springFromDuration(400, bounce), from: 0, to: 1 });
      let highest = 0;
      for (let ms = 0; ms <= 400; ms += 4) highest = Math.max(highest, solution.at(ms / 1000));
      return highest;
    };
    expect(peak(0)).toBeLessThanOrEqual(1.001);
    expect(peak(0.4)).toBeGreaterThan(peak(0.1));
  });
});
