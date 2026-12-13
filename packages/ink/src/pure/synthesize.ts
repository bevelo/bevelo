// Stroke synthesis: raw pointer samples in, resolved ink dynamics out.
// @experimental — may change in any minor release.

import { angleDelta, clampOr, combineResponse, evaluateResponse, lerp, normalizeAngle } from "./math";
import type { InkBrushDefinition, InkCurveInput, InkInputPoint, InkSample } from "./types";

const DEFAULT_FORCE = 0.5;
const DEFAULT_ALTITUDE = Math.PI / 2;
const DEFAULT_TIME_STEP_MS = 16.667;
const VELOCITY_NORMALIZER = 5000;

function usable(point: InkInputPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function smoothingFor(point: InkInputPoint, brush: InkBrushDefinition): number {
  const kind = point.inputType ?? "unknown";
  if (kind === "touch" || kind === "mouse") return brush.smoothing.touch;
  return brush.smoothing.stylus;
}

function smoothPositions(points: readonly InkInputPoint[], brush: InkBrushDefinition): { x: number; y: number; source: InkInputPoint }[] {
  const result: { x: number; y: number; source: InkInputPoint }[] = [];
  for (const point of points) {
    if (!usable(point)) continue;
    const previous = result[result.length - 1];
    if (previous === undefined) {
      result.push({ x: point.x, y: point.y, source: point });
      continue;
    }
    const smoothing = clampOr(smoothingFor(point, brush), 0, 0.98, 0);
    const follow = 1 - smoothing;
    const x = previous.x + (point.x - previous.x) * follow;
    const y = previous.y + (point.y - previous.y) * follow;
    result.push({ x, y, source: point });
  }
  const lastInput = [...points].reverse().find(usable);
  const lastOutput = result[result.length - 1];
  if (lastInput !== undefined && lastOutput !== undefined) {
    result[result.length - 1] = { x: lastInput.x, y: lastInput.y, source: lastOutput.source };
  }
  return result;
}

function inputValue(
  input: InkCurveInput,
  values: {
    force: number;
    altitude: number;
    azimuth: number;
    velocity: number;
    direction: number;
    durationToStart: number;
    durationToEnd: number;
  },
): number {
  if (input === "velocity") return values.velocity / VELOCITY_NORMALIZER;
  if (input === "altitude") return values.altitude / (Math.PI / 2);
  return values[input];
}

/**
 * Resolve a brush's dynamic response curves for every input sample.
 *
 * Velocity is normalized at 5000 world units per second. Altitude is normalized at a perpendicular
 * stylus. Direction is the stroke heading modulo pi, except nibbed brushes where it is the angular
 * distance from the nib direction. The output is purely a function of the stroke data.
 */
export function synthesizeInkSamples(
  points: readonly InkInputPoint[],
  brush: InkBrushDefinition,
  width: number,
): readonly InkSample[] {
  if (!(Number.isFinite(width) && width > 0)) return [];
  const positioned = smoothPositions(points, brush);
  if (positioned.length === 0) return [];

  const times = positioned.map((entry, index) => {
    const explicit = entry.source.time;
    if (explicit !== undefined && Number.isFinite(explicit)) return explicit;
    return index * DEFAULT_TIME_STEP_MS;
  });
  const totalDuration = Math.max(0, (times[times.length - 1] ?? 0) - (times[0] ?? 0)) / 1000;

  const raw: InkSample[] = [];
  let distance = 0;
  for (let i = 0; i < positioned.length; i += 1) {
    const entry = positioned[i]!;
    const previous = positioned[Math.max(0, i - 1)]!;
    const next = positioned[Math.min(positioned.length - 1, i + 1)]!;
    if (i > 0) distance += Math.hypot(entry.x - previous.x, entry.y - previous.y);
    const dt = Math.max(1, (times[Math.min(times.length - 1, i + 1)]! - times[Math.max(0, i - 1)]!) / 1000);
    const velocity = i === 0 ? 0 : Math.hypot(next.x - previous.x, next.y - previous.y) / dt;
    const tangent = Math.atan2(next.y - previous.y, next.x - previous.x);
    const azimuth = clampOr(entry.source.azimuth, -Math.PI * 2, Math.PI * 2, tangent);
    const direction = brush.rendering.kind === "vector" && brush.rendering.nibAngle !== undefined
      ? Math.min(1, angleDelta(tangent, brush.rendering.nibAngle) / (Math.PI / 2))
      : Math.abs(normalizeAngle(tangent)) / Math.PI;
    const force = clampOr(entry.source.pressure, 0, 1, DEFAULT_FORCE);
    const altitude = clampOr(entry.source.altitude, 0, Math.PI / 2, DEFAULT_ALTITUDE);
    const time = times[i]! - times[0]!;
    const values = {
      force,
      altitude,
      azimuth,
      velocity,
      direction,
      durationToStart: totalDuration === 0 ? 1 : Math.min(1, time / 1000 / Math.max(0.001, totalDuration)),
      durationToEnd: totalDuration === 0 ? 1 : Math.min(1, ((times[times.length - 1]! - times[i]!) / 1000) / Math.max(0.001, totalDuration)),
    };
    const resolve = (curves: typeof brush.dynamics.radius, fallback: number): number => {
      let value = fallback;
      for (const response of curves) {
        value = combineResponse(value, evaluateResponse(response, inputValue(response.input, values)), response.math);
      }
      return value;
    };

    raw.push({
      x: entry.x,
      y: entry.y,
      time: times[i]!,
      force,
      altitude,
      azimuth,
      velocity,
      direction,
      radius: (width / 2) * resolve(brush.dynamics.radius, 1),
      radius2: (width / 2) * resolve(brush.dynamics.radius2, 1),
      opacity: clampOr(resolve(brush.dynamics.opacity, 1), 0, 1, 1),
      aspectRatio: resolve(brush.dynamics.aspectRatio, 1),
      edgeWidth: resolve(brush.dynamics.edgeWidth, 0),
      threshold: resolve(brush.dynamics.threshold, 1),
      distance,
    });
  }

  const radiusSmoothing = clampOr(brush.smoothing.radius, 0, 0.95, 0);
  if (radiusSmoothing > 0 && raw.length > 1) {
    const smoothed: InkSample[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const current = raw[i]!;
      const previous = smoothed[i - 1];
      if (previous === undefined) {
        smoothed.push(current);
      } else {
        smoothed.push({ ...current, radius: lerp(previous.radius, current.radius, 1 - radiusSmoothing) });
      }
    }
    return smoothed;
  }
  return raw;
}
