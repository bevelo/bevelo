/** @stable */
// What a pointer did, for a React host: @bevelo/dnd's recogniser, plus the
// physics under a flung sheet or a radial menu.
export { createGestureRecognizer, recognize } from "@bevelo/dnd/gestures";
export type {
  GestureEvent,
  GestureKind,
  GestureOptions,
  GestureRecognizer,
  GestureResult,
  SwipeDirection,
} from "@bevelo/dnd/gestures";

const rubberBandCoefficient = 0.55;

/** How far something dragged `overshoot` px past an edge shows, resisting more the further it goes. */
export function rubberBand(
  overshoot: number,
  dimension: number,
  coefficient = rubberBandCoefficient,
): number {
  if (overshoot <= 0) {
    return 0;
  }
  return (1 - 1 / ((overshoot * coefficient) / dimension + 1)) * dimension;
}

/** How far something thrown at `velocity` px/ms travels before it stops. */
export function projectDistance(velocity: number, rate: number): number {
  return (velocity * rate) / (1 - rate);
}

/** The wedge a stroke points into, from 0 to `count - 1`, or -1 inside the dead zone. */
export function sectorOf(
  dx: number,
  dy: number,
  count: number,
  options: { readonly deadZone?: number | undefined; readonly start?: number | undefined } = {},
): number {
  if (count < 1 || Math.hypot(dx, dy) < (options.deadZone ?? 18)) {
    return -1;
  }
  const turn = (Math.atan2(dx, -dy) / (2 * Math.PI) - (options.start ?? 0) + 2) % 1;
  return Math.round(turn * count) % count;
}

/** A damped spring from `displacement` px away with `velocity` px/ms. */
export function solveSpring(
  response: number,
  dampingRatio: number,
  displacement: number,
  velocity: number,
): {
  readonly position: (time: number) => number;
  readonly velocity: (time: number) => number;
} {
  const omega = (2 * Math.PI) / (response * 1000);
  const zeta = dampingRatio;
  if (Math.abs(zeta - 1) < 1e-6) {
    const b = velocity + omega * displacement;
    return {
      position: (time) => Math.exp(-omega * time) * (displacement + b * time),
      velocity: (time) =>
        Math.exp(-omega * time) * (b - omega * (displacement + b * time)),
    };
  }
  if (zeta < 1) {
    const decay = zeta * omega;
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    const b = (velocity + decay * displacement) / damped;
    return {
      position: (time) =>
        Math.exp(-decay * time) *
        (displacement * Math.cos(damped * time) + b * Math.sin(damped * time)),
      velocity: (time) => {
        const cos = Math.cos(damped * time);
        const sin = Math.sin(damped * time);
        return (
          Math.exp(-decay * time) *
          ((b * damped - decay * displacement) * cos -
            (displacement * damped + decay * b) * sin)
        );
      },
    };
  }
  const root = Math.sqrt(zeta * zeta - 1);
  const fast = -omega * (zeta + root);
  const slow = -omega * (zeta - root);
  const slowWeight = (velocity - fast * displacement) / (slow - fast);
  const fastWeight = displacement - slowWeight;
  return {
    position: (time) =>
      slowWeight * Math.exp(slow * time) + fastWeight * Math.exp(fast * time),
    velocity: (time) =>
      slowWeight * slow * Math.exp(slow * time) + fastWeight * fast * Math.exp(fast * time),
  };
}

interface VelocityTrackerOptions {
  readonly horizon?: number | undefined;
  readonly staleAfter?: number | undefined;
  readonly maxSpeed?: number | undefined;
  readonly capacity?: number | undefined;
}

/**
 * Release velocity along one axis, in px/ms. `add(time, position)` on each
 * move, then `velocity(now)` on release.
 */
export function createVelocityTracker(options: VelocityTrackerOptions = {}): {
  readonly add: (time: number, position: number) => void;
  readonly velocity: (now: number) => number;
  readonly reset: () => void;
} {
  const horizon = options.horizon ?? 70;
  const staleAfter = options.staleAfter ?? 40;
  const maxSpeed = options.maxSpeed ?? 8;
  const capacity = options.capacity ?? 20;
  const samples: Array<{ readonly time: number; readonly position: number }> = [];

  function add(time: number, position: number): void {
    const newest = samples[samples.length - 1];
    if (newest !== undefined && time <= newest.time) {
      return;
    }
    samples.push({ time, position });
    if (samples.length > capacity) {
      samples.shift();
    }
  }

  function velocity(now: number): number {
    if (samples.length < 2) {
      return 0;
    }
    const newest = samples[samples.length - 1]!;
    if (now - newest.time > staleAfter) {
      return 0;
    }
    const window = samples.filter((sample) => newest.time - sample.time <= horizon);
    if (window.length < 2) {
      return 0;
    }
    let meanTime = 0;
    let meanPosition = 0;
    for (const sample of window) {
      meanTime += sample.time / window.length;
      meanPosition += sample.position / window.length;
    }
    let covariance = 0;
    let variance = 0;
    for (const sample of window) {
      const dt = sample.time - meanTime;
      covariance += dt * (sample.position - meanPosition);
      variance += dt * dt;
    }
    const fitted = variance > 0 ? covariance / variance : 0;
    return Math.max(-maxSpeed, Math.min(maxSpeed, fitted));
  }

  function reset(): void {
    samples.length = 0;
  }

  return { add, velocity, reset };
}
