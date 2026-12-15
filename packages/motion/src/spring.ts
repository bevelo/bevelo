// Analytic damped harmonic oscillator.
//
// A spring is a linear ODE, so its solution has a closed form and a value at time
// t is a pure function of t. That is the whole point of this module: no per-frame
// integration means no drift, no frame-rate dependence and no hidden state, and a
// test can sample the motion at any timestamp without running it.
//
// Rejected alternatives:
// - Integrating per frame (the usual v += a * dt): the result depends on the frame
//   rate, overshoots differently on a 120Hz display, and a dropped frame changes
//   where the motion ends up.
// - Pretending every spring is underdamped: a critically damped spring computed
//   with the sine formula divides by a zero frequency and returns NaN.
//
// @stable — follows semver.

import type { Easing } from "./easing";

/** Physical description of a spring plus its endpoints, all optional; see {@link DEFAULT_SPRING}. */
export interface SpringConfig {
  /** Spring constant. Higher pulls harder: shorter duration, more overshoot at equal damping. */
  readonly stiffness?: number;
  /** Friction. Higher removes overshoot; above 2 * sqrt(stiffness * mass) the motion becomes sluggish. */
  readonly damping?: number;
  /** Inertia. Higher is slower to start and harder to stop. */
  readonly mass?: number;
  /** Value at t = 0. Defaults to 0. */
  readonly from?: number;
  /** Resting value the spring settles on. Defaults to 1. */
  readonly to?: number;
  /** Initial velocity in value units per second. Defaults to 0 (released from rest). */
  readonly velocity?: number;
}

/**
 * Defaults chosen to feel like a good UI spring: ~0.6s to settle, almost no
 * overshoot, no perceptible acceleration delay. They are a single declaration so
 * the runtime value and the type cannot drift apart.
 */
export const DEFAULT_SPRING: Required<SpringConfig> = {
  stiffness: 170,
  damping: 26,
  mass: 1,
  from: 0,
  to: 1,
  velocity: 0,
};

/** Default tolerance for {@link SpringSolution.duration}: a tenth of a pixel at 100dpi. */
const DEFAULT_EPSILON = 0.001;

/** Bisection depth used to refine the first settling time inside a sampled step. */
const BISECTION_ITERATIONS = 60;

/**
 * A solved spring. Every method is a pure function of its argument: two calls
 * with the same timestamp return the same number, in any order, on any frame rate.
 */
export interface SpringSolution {
  /** Value at `seconds` after release; negative times clamp to the release value. */
  at(seconds: number): number;
  /** Rate of change at `seconds`, in value units per second. */
  velocityAt(seconds: number): number;
  /**
   * First time both the displacement and the velocity are within `epsilon` of
   * rest, in seconds. Finite for every accepted config, and never increasing as
   * damping rises towards critical (past critical, more damping genuinely makes a
   * spring slower; see {@link solveSpring}).
   */
  duration(epsilon?: number): number;
}

function requireFinite(name: keyof SpringConfig, value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`spring ${name} must be finite, received ${value}`);
  }
}

function requirePositive(name: keyof SpringConfig, value: number): void {
  requireFinite(name, value);
  if (value <= 0) {
    throw new RangeError(`spring ${name} must be greater than 0, received ${value}`);
  }
}

/**
 * Solves a spring once, in closed form, for the underdamped, critically damped
 * and overdamped cases, and returns a sampler for the result.
 *
 * Throws a RangeError for non-finite values or a non-positive stiffness, mass or
 * damping: those configs have no finite settling time, and a silent NaN would
 * surface as an element frozen somewhere between two values.
 */
export function solveSpring(config: SpringConfig = {}): SpringSolution {
  const {
    stiffness = DEFAULT_SPRING.stiffness,
    damping = DEFAULT_SPRING.damping,
    mass = DEFAULT_SPRING.mass,
    from = DEFAULT_SPRING.from,
    to = DEFAULT_SPRING.to,
    velocity = DEFAULT_SPRING.velocity,
  } = config;
  requirePositive("stiffness", stiffness);
  requirePositive("mass", mass);
  // A spring with no damping oscillates forever and never settles, so duration()
  // would be infinite and every caller would have to handle that. Rejected:
  // returning Infinity from duration(): the type says number and an animation
  // loop would run until the tab closed.
  requirePositive("damping", damping);
  requireFinite("from", from);
  requireFinite("to", to);
  requireFinite("velocity", velocity);

  const displacement = from - to;
  const omega = Math.sqrt(stiffness / mass);
  // Semi-implicit units: c = 2 * zeta * sqrt(k * m). Compared against the
  // discriminant rather than zeta because the discriminant is what decides the
  // branch, and it stays exact for the common integer configs (k=100, c=20).
  const discriminant = damping * damping - 4 * mass * stiffness;
  const criticalScale = Math.max(1, damping * damping, 4 * mass * stiffness);
  const isCritical = Math.abs(discriminant) <= 1e-12 * criticalScale;

  let at: (seconds: number) => number;
  let velocityAt: (seconds: number) => number;
  let decay: number;
  let omegaD = 0;

  if (isCritical) {
    const rate = omega;
    const linear = velocity + rate * displacement;
    const vBase = -rate * displacement + linear;
    const vSlope = rate * linear;
    at = (seconds) => (seconds <= 0 ? from : to + (displacement + linear * seconds) * Math.exp(-rate * seconds));
    velocityAt = (seconds) => (seconds <= 0 ? velocity : Math.exp(-rate * seconds) * (vBase - vSlope * seconds));
    decay = rate;
  } else if (discriminant < 0) {
    const alpha = damping / (2 * mass);
    const damped = omega * Math.sqrt(1 - (damping / (2 * Math.sqrt(stiffness * mass))) ** 2);
    const sine = (velocity + alpha * displacement) / damped;
    const vCos = -alpha * displacement + damped * sine;
    const vSin = -alpha * sine - damped * displacement;
    omegaD = damped;
    at = (seconds) =>
      seconds <= 0
        ? from
        : to + Math.exp(-alpha * seconds) * (displacement * Math.cos(damped * seconds) + sine * Math.sin(damped * seconds));
    velocityAt = (seconds) => {
      if (seconds <= 0) return velocity;
      const angle = damped * seconds;
      return Math.exp(-alpha * seconds) * (vCos * Math.cos(angle) + vSin * Math.sin(angle));
    };
    decay = alpha;
  } else {
    const root = Math.sqrt(discriminant);
    const slow = (-damping + root) / (2 * mass);
    const fast = (-damping - root) / (2 * mass);
    const slowCoeff = (velocity - fast * displacement) / (slow - fast);
    const fastCoeff = displacement - slowCoeff;
    const slowVel = slowCoeff * slow;
    const fastVel = fastCoeff * fast;
    at = (seconds) =>
      seconds <= 0 ? from : to + slowCoeff * Math.exp(slow * seconds) + fastCoeff * Math.exp(fast * seconds);
    velocityAt = (seconds) =>
      seconds <= 0 ? velocity : slowVel * Math.exp(slow * seconds) + fastVel * Math.exp(fast * seconds);
    decay = -slow;
  }

  const pointSettled = (s: number, epsilon: number): boolean =>
    Math.abs(at(s) - to) <= epsilon && Math.abs(velocityAt(s)) <= epsilon;

  const lookahead = omegaD > 0 ? Math.PI / (2 * omegaD) : 0;
  const settled = (s: number, epsilon: number): boolean =>
    pointSettled(s, epsilon) && (lookahead <= 0 || pointSettled(s + lookahead, epsilon));
  let defaultDuration = -1;
  let durationCache: Map<number, number> | undefined;

  const duration = (epsilon: number = DEFAULT_EPSILON): number => {
    if (!Number.isFinite(epsilon) || !(epsilon > 0)) {
      throw new RangeError(`spring duration epsilon must be a finite number > 0, received ${epsilon}`);
    }
    if (epsilon === DEFAULT_EPSILON) {
      if (defaultDuration >= 0) return defaultDuration;
    } else if (durationCache !== undefined) {
      const cached = durationCache.get(epsilon);
      if (cached !== undefined) return cached;
    }

    let result = 0;
    if (!settled(0, epsilon)) {
      const amplitude = Math.max(1, Math.abs(displacement), Math.abs(velocity) / decay);
      let horizon = Math.log(amplitude / epsilon) / decay + 1;
      let guard = 0;
      while (!settled(horizon, epsilon) && guard < 64) {
        horizon *= 2;
        guard += 1;
      }

      const samples = 1024;
      const step = horizon / samples;
      let previous = 0;
      result = horizon;
      for (let index = 1; index <= samples; index += 1) {
        const time = index * step;
        if (settled(time, epsilon)) {
          let low = previous;
          let high = time;
          for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
            const mid = (low + high) / 2;
            if (settled(mid, epsilon)) high = mid;
            else low = mid;
          }
          result = high;
          break;
        }
        previous = time;
      }
    }

    if (epsilon === DEFAULT_EPSILON) {
      defaultDuration = result;
    } else {
      (durationCache ??= new Map()).set(epsilon, result);
    }
    return result;
  };

  return { at, velocityAt, duration };
}

/**
 * A spring as an easing over 0..1, for APIs that take an Easing (keyframes, CSS
 * interpolation). The motion is the spring's: sampled at progress * duration().
 *
 * `from` and `to` in the config are ignored: an easing's output range is fixed at
 * 0..1 by definition, and normalising to a caller's arbitrary range here would
 * make the same config mean different things in different call sites.
 */
export function springEasing(config: SpringConfig = {}): Easing {
  const solution = solveSpring({ ...config, from: 0, to: 1 });
  const total = solution.duration();
  return (progress: number): number => {
    if (!(progress > 0)) return 0;
    if (progress >= 1) return 1;
    return solution.at(progress * total);
  };
}

/**
 * A spring described by how long it takes and how much it overshoots —
 * the duration-and-bounce shape a designer actually thinks in.
 *
 * bounce maps to a damping ratio through the underdamped overshoot curve
 * (overshoot = e^(-pi*zeta/sqrt(1-zeta^2)), inverted); the stiffness is then
 * solved so the spring's own settle time lands on `durationMs`. Explicit
 * stiffness/damping fields on a transition still win over this conversion.
 */
const DURATION_SPRING_CACHE = /* @__PURE__ */ new Map<
  string,
  { readonly stiffness: number; readonly damping: number; readonly mass: number }
>();
const DURATION_SPRING_CACHE_MAX = 256;

export function springFromDuration(
  durationMs: number,
  bounce = 0.25,
): { readonly stiffness: number; readonly damping: number; readonly mass: number } {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError(`springFromDuration durationMs must be positive, received ${durationMs}`);
  }
  const clamped = Math.min(1, Math.max(0, bounce));
  const key = `${durationMs}:${clamped}`;
  const hit = DURATION_SPRING_CACHE.get(key);
  if (hit !== undefined) return { ...hit };
  // Inverted overshoot curve: zeta = |ln b| / sqrt(pi^2 + ln^2 b). b=0 gives a
  // critically damped spring (no overshoot); b=1 the floor below.
  const log = clamped <= 0 ? Number.POSITIVE_INFINITY : Math.log(clamped);
  const zeta = clamped <= 0 ? 1 : Math.min(1, Math.max(0.05, Math.abs(log) / Math.sqrt(Math.PI ** 2 + log * log)));
  const mass = 1;
  const targetSeconds = durationMs / 1000;
  // Settle time falls as stiffness rises, so a spring that settles too fast is
  // too stiff. Bisection on a log scale converges in a few dozen solves, and this
  // runs once per transition, not per frame.
  let lo = 1;
  let hi = 100000;
  for (let i = 0; i < 40; i += 1) {
    const mid = Math.sqrt(lo * hi);
    const seconds = solveSpring({ stiffness: mid, damping: 2 * zeta * Math.sqrt(mid * mass), mass, from: 0, to: 1 }).duration();
    if (seconds < targetSeconds) hi = mid;
    else lo = mid;
  }
  const stiffness = Math.sqrt(lo * hi);
  const solved = { stiffness, damping: 2 * zeta * Math.sqrt(stiffness * mass), mass };
  if (DURATION_SPRING_CACHE.size >= DURATION_SPRING_CACHE_MAX) {
    const oldest = DURATION_SPRING_CACHE.keys().next().value;
    if (oldest !== undefined) DURATION_SPRING_CACHE.delete(oldest);
  }
  DURATION_SPRING_CACHE.set(key, solved);
  return { ...solved };
}
