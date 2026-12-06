// Curves as pure functions. An Easing maps progress to progress; it never reads
// the clock and never touches the DOM, which is why it can be sampled at
// arbitrary points and asserted on directly.
//
// The named curves are written as closed forms rather than as cubic-bezier
// control points. Both are possible; a closed form needs no solver, is exact at
// the endpoints and reads as the shape it is.
//
// @stable — follows semver.

/** Maps normalised progress (0..1) to an eased fraction (0..1, or beyond for overshoot curves). */
export type Easing = (progress: number) => number;

/** Constant speed. The only curve with no acceleration, and the default for linear motion. */
export const linear: Easing = (progress) => progress;

/** Quadratic ease-in: slow start, fast finish. */
export const easeIn: Easing = (progress) => progress * progress;

/** Quadratic ease-out: fast start, slow finish. The default for exits. */
export const easeOut: Easing = (progress) => 1 - (1 - progress) * (1 - progress);

/** Quadratic ease-in-out: slow at both ends. */
export const easeInOut: Easing = (progress) =>
  progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;

/** Cubic ease-out: the standard "settle into place" curve. */
export const easeOutCubic: Easing = (progress) => 1 - (1 - progress) ** 3;

/** Cubic ease-in-out: symmetric, used for moves that start and end at rest. */
export const easeInOutCubic: Easing = (progress) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;

/** Quintic ease-out: a sharper stop than cubic, for short distances. */
export const easeOutQuint: Easing = (progress) => 1 - (1 - progress) ** 5;

/** Exponential ease-out: almost all of the travel in the first third. */
export const easeOutExpo: Easing = (progress) =>
  progress >= 1 ? 1 : 1 - 2 ** (-10 * progress);

/**
 * Ease-out with a slight overshoot before settling. Deliberately not monotone:
 * the overshoot is the point. Use it for elements that arrive rather than grow.
 */
export const easeOutBack: Easing = (progress) => {
  // The endpoints are stated rather than computed: the polynomial evaluates to
  // 2.2e-16 at 0 in floating point, and a motion that starts a hair below zero
  // is a motion that flickers.
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const back = 1.70158;
  const shifted = progress - 1;
  return 1 + (back + 1) * shifted ** 3 + back * shifted ** 2;
};

/**
 * CSS `linear()` as an Easing: piecewise-linear through the given y stops,
 * evenly spaced in x, first stop at progress 0 and last at progress 1. This is
 * how a spring is written as a timing function — sampled, not solved — so the
 * curve is exact at every stop and cheap everywhere between.
 */
export function linearEasing(...stops: readonly number[]): Easing {
  if (stops.length === 0) {
    throw new RangeError("linearEasing needs at least one stop");
  }
  for (const stop of stops) {
    if (!Number.isFinite(stop)) {
      throw new RangeError(`linearEasing stops must be finite, received ${stop}`);
    }
  }
  const last = stops.length - 1;
  const first = stops[0] as number;
  if (last === 0) {
    return (progress) => {
      if (!Number.isFinite(progress)) {
        throw new RangeError(`linearEasing easing needs a finite progress, received ${progress}`);
      }
      return first;
    };
  }
  const final = stops[last] as number;
  return (progress) => {
    if (!Number.isFinite(progress)) {
      throw new RangeError(`linearEasing easing needs a finite progress, received ${progress}`);
    }
    if (progress <= 0) return first;
    if (progress >= 1) return final;
    const position = progress * last;
    const index = Math.max(0, Math.min(Math.floor(position), last - 1));
    const fraction = position - index;
    const from = stops[index] as number;
    const to = stops[index + 1] as number;
    return from + (to - from) * fraction;
  };
}

/* -------------------------------------------------------------------------
   Role curves.
   Pick by what the motion does, not by tuning each component: something
   arriving, something leaving, something moving on screen, a small
   confirmation, and settling after a drag or release. They are the same
   values the stylesheet exposes as --ui-ease-* tokens, so a JS-driven motion
   and a CSS transition speak one vocabulary.
   ------------------------------------------------------------------------- */

/** Entrances: fast start, gentle settle. Panels, toasts, popovers arriving. */
export const easeEnter = cubicBezier(0, 0, 0.58, 1);

/** Exits: slow start, fast finish. Things leaving should get out of the way. */
export const easeExit = cubicBezier(0.42, 0, 1, 1);

/** On-screen moves: symmetric. Reorders, slides, position changes in place. */
export const easeMove = cubicBezier(0.42, 0, 0.58, 1);

/** Strong ease-out for small click-confirmation parts — a check, a tick. */
export const easeEmphasis = cubicBezier(0.22, 1, 0.36, 1);

/** Overshoot for small confirmations that should feel sprung, not eased. */
export const easePop = cubicBezier(0.34, 1.56, 0.64, 1);

/** Post-drag settling: a sampled spring (the CSS linear() curve), with a
    slight overshoot and a soft return. Fallback where springs are too heavy. */
export const easeSpringSettle = linearEasing(0, 0.32, 0.78, 1.04, 1.09, 1.06, 1.02, 1, 0.99, 0.99, 1);

const NEWTON_ITERATIONS = 12;
/** Below this slope Newton's step explodes or lands outside [0,1]. */
const NEWTON_MIN_SLOPE = 0.001;
/**
 * Root tolerance on x. Tighter than the required 1e-6 on y because a nearly
 * vertical segment (x1 = x2 = 0) multiplies an error in x by dy/dx, which can be
 * two orders of magnitude.
 */
const ROOT_EPSILON = 1e-9;
const BISECTION_ITERATIONS = 60;

/**
 * The CSS cubic-bezier(x1, y1, x2, y2) curve as an Easing. x controls *when* the
 * motion happens and must stay in 0..1 (the solver needs a monotone x); y controls
 * *how much* and may leave 0..1 for overshoot.
 *
 * Input is clamped to 0..1 and the endpoints are exact, so an animation that
 * finishes on progress 1 lands on the target rather than 1 - 1e-9.
 *
 * Throws a RangeError for non-finite arguments or x values outside 0..1: an
 * unusable curve is a caller bug, and a plausible-looking wrong curve is worse
 * than a loud failure.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  if (!Number.isFinite(x1)) throw new RangeError(`cubicBezier x1 must be finite, received ${x1}`);
  if (!Number.isFinite(y1)) throw new RangeError(`cubicBezier y1 must be finite, received ${y1}`);
  if (!Number.isFinite(x2)) throw new RangeError(`cubicBezier x2 must be finite, received ${x2}`);
  if (!Number.isFinite(y2)) throw new RangeError(`cubicBezier y2 must be finite, received ${y2}`);
  if (x1 < 0 || x1 > 1) throw new RangeError(`cubicBezier x1 must be within 0..1, received ${x1}`);
  if (x2 < 0 || x2 > 1) throw new RangeError(`cubicBezier x2 must be within 0..1, received ${x2}`);

  if (x1 === y1 && x2 === y2) {
    return (progress: number): number => {
      if (!Number.isFinite(progress)) {
        throw new RangeError(`cubicBezier easing needs a finite progress, received ${progress}`);
      }
      if (progress <= 0) return 0;
      if (progress >= 1) return 1;
      return progress;
    };
  }

  // Horner coefficients for x(t) and y(t), precomputed once per curve.
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  return (progress: number): number => {
    if (!Number.isFinite(progress)) {
      throw new RangeError(`cubicBezier easing needs a finite progress, received ${progress}`);
    }
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;

    // Newton first: quadratic convergence on the smooth middle of the curve,
    // falling back to bisection when the slope is near zero or leaves [0, 1].
    let t = progress;
    let solved = false;
    for (let iteration = 0; iteration < NEWTON_ITERATIONS; iteration += 1) {
      const error = ((ax * t + bx) * t + cx) * t - progress;
      if (Math.abs(error) < ROOT_EPSILON) {
        solved = true;
        break;
      }
      const slope = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(slope) < NEWTON_MIN_SLOPE) break;
      const next = t - error / slope;
      if (!(next >= 0 && next <= 1)) break;
      t = next;
    }

    if (!solved) {
      let low = 0;
      let high = 1;
      t = progress;
      for (let iteration = 0; iteration < BISECTION_ITERATIONS; iteration += 1) {
        t = (low + high) / 2;
        const error = ((ax * t + bx) * t + cx) * t - progress;
        if (Math.abs(error) < ROOT_EPSILON) break;
        if (error > 0) high = t;
        else low = t;
        if (high - low < ROOT_EPSILON) break;
      }
    }

    return ((ay * t + by) * t + cy) * t;
  };
}
