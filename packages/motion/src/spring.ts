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
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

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

interface ResolvedSpring {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly from: number;
  readonly to: number;
  readonly velocity: number;
}

function resolve(config: SpringConfig): ResolvedSpring {
  const resolved: ResolvedSpring = {
    stiffness: config.stiffness ?? DEFAULT_SPRING.stiffness,
    damping: config.damping ?? DEFAULT_SPRING.damping,
    mass: config.mass ?? DEFAULT_SPRING.mass,
    from: config.from ?? DEFAULT_SPRING.from,
    to: config.to ?? DEFAULT_SPRING.to,
    velocity: config.velocity ?? DEFAULT_SPRING.velocity,
  };
  requirePositive("stiffness", resolved.stiffness);
  requirePositive("mass", resolved.mass);
  // A spring with no damping oscillates forever and never settles, so duration()
  // would be infinite and every caller would have to handle that. Rejected:
  // returning Infinity from duration(): the type says number and an animation
  // loop would run until the tab closed.
  requirePositive("damping", resolved.damping);
  requireFinite("from", resolved.from);
  requireFinite("to", resolved.to);
  requireFinite("velocity", resolved.velocity);
  return resolved;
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
  const { stiffness, damping, mass, from, to, velocity } = resolve(config);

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
  // Rate of the slowest decaying term, used to bound the settling horizon.
  let decay: number;
  // Angular frequency for underdamped springs, used to guard against single-sample phase-space false settles.
  let omegaD = 0;

  if (isCritical) {
    const rate = omega;
    const linear = velocity + rate * displacement;
    at = (seconds) => to + (displacement + linear * seconds) * Math.exp(-rate * seconds);
    velocityAt = (seconds) =>
      Math.exp(-rate * seconds) * (-rate * displacement + linear - rate * linear * seconds);
    decay = rate;
  } else if (discriminant < 0) {
    const alpha = damping / (2 * mass);
    const damped = omega * Math.sqrt(1 - (damping / (2 * Math.sqrt(stiffness * mass))) ** 2);
    omegaD = damped;
    const sine = (velocity + alpha * displacement) / damped;
    at = (seconds) =>
      to +
      Math.exp(-alpha * seconds) *
        (displacement * Math.cos(damped * seconds) + sine * Math.sin(damped * seconds));
    velocityAt = (seconds) => {
      const envelope = Math.exp(-alpha * seconds);
      return (
        envelope *
        ((-alpha * displacement + damped * sine) * Math.cos(damped * seconds) +
          (-alpha * sine - damped * displacement) * Math.sin(damped * seconds))
      );
    };
    decay = alpha;
  } else {
    const root = Math.sqrt(discriminant);
    const slow = (-damping + root) / (2 * mass);
    const fast = (-damping - root) / (2 * mass);
    const slowCoefficient = (velocity - fast * displacement) / (slow - fast);
    const fastCoefficient = displacement - slowCoefficient;
    at = (seconds) =>
      to +
      slowCoefficient * Math.exp(slow * seconds) +
      fastCoefficient * Math.exp(fast * seconds);
    velocityAt = (seconds) =>
      slowCoefficient * slow * Math.exp(slow * seconds) +
      fastCoefficient * fast * Math.exp(fast * seconds);
    decay = -slow;
  }

  const value = (seconds: number): number => at(Math.max(0, seconds));

  const durationCache = new Map<number, number>();
  const duration = (epsilon: number = DEFAULT_EPSILON): number => {
    if (!Number.isFinite(epsilon) || !(epsilon > 0)) {
      throw new RangeError(`spring duration epsilon must be a finite number > 0, received ${epsilon}`);
    }
    const cached = durationCache.get(epsilon);
    if (cached !== undefined) return cached;

    const pointSettled = (seconds: number): boolean =>
      Math.abs(value(seconds) - to) <= epsilon && Math.abs(velocityAt(seconds)) <= epsilon;
    const lookahead = omegaD > 0 ? Math.PI / (2 * omegaD) : 0;
    const settled = (seconds: number): boolean =>
      pointSettled(seconds) && (lookahead <= 0 || pointSettled(seconds + lookahead));

    let result: number;
    if (settled(0)) {
      result = 0;
    } else {
      // Bound the search with the slowest exponential: |amplitude| * e^(-decay t)
      // eventually drops below epsilon, for the displacement and (scaled) for the
      // velocity. Overdamped springs have a second exponent whose coefficient can
      // be larger than the initial displacement, so the bound is doubled until it
      // actually holds instead of trusting the estimate.
      const amplitude = Math.max(1, Math.abs(displacement), Math.abs(velocity) / decay);
      let horizon = Math.log(amplitude / epsilon) / decay + 1;
      let guard = 0;
      while (!settled(horizon) && guard < 64) {
        horizon *= 2;
        guard += 1;
      }

      const samples = 1024;
      const step = horizon / samples;
      let previous = 0;
      let found = false;
      result = horizon;
      for (let index = 1; index <= samples; index += 1) {
        const time = index * step;
        if (settled(time)) {
          // Bisect inside one step. The settled predicate is not monotone over
          // the whole flight (an underdamped spring is briefly at rest at every
          // turning point, with velocity near zero), but between neighbouring
          // samples it has a single transition, and any point that satisfies it
          // is a valid settling time.
          let low = previous;
          let high = time;
          for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
            const mid = (low + high) / 2;
            if (settled(mid)) high = mid;
            else low = mid;
          }
          result = high;
          found = true;
          break;
        }
        previous = time;
      }
      if (!found) result = horizon;
    }

    durationCache.set(epsilon, result);
    return result;
  };

  return { at: value, velocityAt: (seconds) => velocityAt(Math.max(0, seconds)), duration };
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
const DURATION_SPRING_CACHE = new Map<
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
