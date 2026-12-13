// Deterministic numeric primitives for ink synthesis and procedural texture generation.
// @experimental — may change in any minor release.

import type { InkCurvePoint, InkResponseCurve } from "./types";

/** Clamp a finite number, substituting a fallback for missing or non-finite input. */
export function clampOr(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Linear interpolation. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Normalize `value` into `min..max`, clamped to 0..1. */
export function normalize01(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  return clampOr((value - min) / (max - min), 0, 1, 0);
}

/** A fast deterministic integer hash. */
export function hash32(seed: number): number {
  let x = seed >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** A deterministic float in `0..1` for integer lattice coordinates. */
export function latticeNoise(x: number, y: number, seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ Math.imul(x | 0, 0x27d4eb2d), 0x165667b1);
  h = Math.imul(h ^ Math.imul(y | 0, 0x9e3779b9), 0x85ebca6b);
  return hash32(h) / 0xffffffff;
}

/** Smooth value noise at a continuous coordinate. */
export function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const a = latticeNoise(xi, yi, seed);
  const b = latticeNoise(xi + 1, yi, seed);
  const c = latticeNoise(xi, yi + 1, seed);
  const d = latticeNoise(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

/** Fractal value noise, normalized approximately to 0..1. */
export function fractalNoise(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise(x * frequency, y * frequency, seed + i * 1013) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total === 0 ? 0 : sum / total;
}

/** A deterministic reproducible random stream. */
export function createRandom(seed: number): () => number {
  let state = hash32(seed || 1);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function sortedControls(controls: readonly InkCurvePoint[]): InkCurvePoint[] {
  return [...controls]
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    .sort((a, b) => a.x - b.x);
}

/** Evaluate a monotone cubic curve through normalized control points. */
export function evaluateControlCurve(controls: readonly InkCurvePoint[], input: number): number {
  const points = sortedControls(controls);
  if (points.length === 0) return 1;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (input <= first.x) return first.y;
  if (input >= last.x) return last.y;
  if (points.length === 1) return first.y;

  let index = 0;
  while (index + 1 < points.length && input > points[index + 1]!.x) index += 1;
  const p0 = points[Math.max(0, index - 1)]!;
  const p1 = points[index]!;
  const p2 = points[Math.min(points.length - 1, index + 1)]!;
  const p3 = points[Math.min(points.length - 1, index + 2)]!;
  const dx = p2.x - p1.x;
  if (!(dx > 0)) return p2.y;
  const t = (input - p1.x) / dx;

  const m1x = p2.x - p0.x;
  const m2x = p3.x - p1.x;
  const m1 = m1x === 0 ? 0 : ((p2.y - p0.y) / m1x) * dx;
  const m2 = m2x === 0 ? 0 : ((p3.y - p1.y) / m2x) * dx;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p1.y +
    (t3 - 2 * t2 + t) * m1 +
    (-2 * t3 + 3 * t2) * p2.y +
    (t3 - t2) * m2
  );
}

/** Evaluate one brush response curve into its declared output range. */
export function evaluateResponse(curve: InkResponseCurve, input: number): number {
  const maxInput = curve.maxInput;
  const normalized = maxInput === undefined ? clampOr(input, 0, 1, 0) : normalize01(input, maxInput[0], maxInput[1]);
  const curved = clampOr(evaluateControlCurve(curve.controls, normalized), 0, 1.25, 0);
  return lerp(curve.output[0], curve.output[1], Math.min(1, curved));
}

/** Combine a response value using the semantics exposed by the analyzed ink model. */
export function combineResponse(current: number, value: number, math: InkResponseCurve["math"]): number {
  if (math === "max") return Math.max(current, value);
  if (math === "multiplyTowardsOne") return 1 - (1 - current) * value;
  return current * value;
}

/** Normalize an angle to `-PI..PI`. */
export function normalizeAngle(angle: number): number {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}

/** Smallest absolute angle between two directions. */
export function angleDelta(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}
