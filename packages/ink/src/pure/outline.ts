// Variable-width vector ink outlines with pressure tapering, nib geometry and cap shapes.
// @experimental — may change in any minor release.

import { clampOr } from "./math";
import type { InkBrushDefinition, InkSample } from "./types";

const CAP_SEGMENTS = 16;
const MIN_RADIUS_SHARE = 0.025;

function easeOut(t: number): number {
  const x = clampOr(t, 0, 1, 0);
  return x * (2 - x);
}

function baseRadius(sample: InkSample, brush: InkBrushDefinition, width: number): number {
  if (brush.rendering.kind !== "vector") return sample.radius;
  const radius = brush.rendering.fixedWidth === true ? width / 2 : sample.radius;
  return radius * (1 - clampOr(brush.rendering.thinning, 0, 1, 0) * (1 - clampOr(sample.force, 0, 1, 0.5)));
}

function taperAt(distance: number, total: number, startLength: number, endLength: number): number {
  let factor = 1;
  if (startLength > 0) factor *= Math.max(MIN_RADIUS_SHARE, easeOut(distance / startLength));
  if (endLength > 0) factor *= Math.max(MIN_RADIUS_SHARE, easeOut((total - distance) / endLength));
  return factor;
}

function nibSupport(
  radius: number,
  brush: Extract<InkBrushDefinition["rendering"], { readonly kind: "vector" }>,
  directionAngle: number,
): number {
  if (brush.nibAngle === undefined || brush.nibScale === undefined) return radius;
  const scale = Math.max(0.01, brush.nibScale);
  const delta = directionAngle - brush.nibAngle;
  const major = Math.cos(delta);
  const minor = Math.sin(delta) * scale;
  return radius * Math.sqrt(major * major + minor * minor);
}

function circle(x: number, y: number, radius: number): { readonly x: number; readonly y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < CAP_SEGMENTS * 2; i += 1) {
    const angle = (i / (CAP_SEGMENTS * 2)) * Math.PI * 2;
    points.push({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
  }
  return points;
}

/** The closed filled outline of synthesized vector samples. */
export function vectorInkOutline(
  samples: readonly InkSample[],
  brush: InkBrushDefinition,
  width: number,
): readonly { readonly x: number; readonly y: number }[] {
  if (samples.length === 0 || brush.rendering.kind !== "vector") return [];
  const first = samples[0]!;
  if (samples.length === 1) return circle(first.x, first.y, baseRadius(first, brush, width));

  const distances: number[] = [0];
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    distances.push(distances[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = distances[distances.length - 1] ?? 0;
  if (total <= 1e-9) return circle(first.x, first.y, baseRadius(first, brush, width));

  const rendering = brush.rendering;
  const startLength = rendering.taperStart * width;
  const endLength = rendering.taperEnd * width;
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];

  for (let i = 0; i < samples.length; i += 1) {
    const previous = samples[Math.max(0, i - 1)]!;
    const current = samples[i]!;
    const next = samples[Math.min(samples.length - 1, i + 1)]!;
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const normalAngle = Math.atan2(ny, nx);
    const taper = taperAt(current.distance, total, startLength, endLength);
    const unshaped = baseRadius(current, brush, width) * taper * Math.max(0.05, current.aspectRatio);
    const radius = Math.max(0.01, nibSupport(unshaped, rendering, normalAngle));
    left.push({ x: current.x + nx * radius, y: current.y + ny * radius });
    right.push({ x: current.x - nx * radius, y: current.y - ny * radius });
  }

  const polygon: { x: number; y: number }[] = [];
  const cap = rendering.cap;
  const start = samples[0]!;
  const end = samples[samples.length - 1]!;
  const startNext = samples[1]!;
  const endPrevious = samples[samples.length - 2]!;
  const startAngle = Math.atan2(startNext.y - start.y, startNext.x - start.x);
  const endAngle = Math.atan2(end.y - endPrevious.y, end.x - endPrevious.x);

  if (cap === "square") {
    const startTaper = taperAt(start.distance, total, startLength, endLength);
    const endTaper = taperAt(end.distance, total, startLength, endLength);
    const sRadius = nibSupport(baseRadius(start, brush, width) * startTaper, rendering, startAngle);
    const eRadius = nibSupport(baseRadius(end, brush, width) * endTaper, rendering, endAngle);
    left[0] = { x: left[0]!.x - Math.cos(startAngle) * sRadius, y: left[0]!.y - Math.sin(startAngle) * sRadius };
    right[0] = { x: right[0]!.x - Math.cos(startAngle) * sRadius, y: right[0]!.y - Math.sin(startAngle) * sRadius };
    left[left.length - 1] = { x: left[left.length - 1]!.x + Math.cos(endAngle) * eRadius, y: left[left.length - 1]!.y + Math.sin(endAngle) * eRadius };
    right[right.length - 1] = { x: right[right.length - 1]!.x + Math.cos(endAngle) * eRadius, y: right[right.length - 1]!.y + Math.sin(endAngle) * eRadius };
  }

  if (cap === "round") {
    const startTaper = taperAt(start.distance, total, startLength, endLength);
    const startBase = baseRadius(start, brush, width) * startTaper;
    for (let i = 0; i <= CAP_SEGMENTS; i += 1) {
      const angle = startAngle - Math.PI / 2 - (i / CAP_SEGMENTS) * Math.PI;
      const radius = nibSupport(startBase, rendering, angle);
      polygon.push({ x: start.x + Math.cos(angle) * radius, y: start.y + Math.sin(angle) * radius });
    }
  } else {
    polygon.push({ x: left[0]!.x, y: left[0]!.y });
  }

  for (let i = 1; i < left.length; i += 1) polygon.push({ x: left[i]!.x, y: left[i]!.y });

  if (cap === "round") {
    const endTaper = taperAt(end.distance, total, startLength, endLength);
    const endBase = baseRadius(end, brush, width) * endTaper;
    for (let i = 0; i <= CAP_SEGMENTS; i += 1) {
      const angle = endAngle + Math.PI / 2 - (i / CAP_SEGMENTS) * Math.PI;
      const radius = nibSupport(endBase, rendering, angle);
      polygon.push({ x: end.x + Math.cos(angle) * radius, y: end.y + Math.sin(angle) * radius });
    }
  } else {
    polygon.push(right[right.length - 1]!);
  }

  for (let i = right.length - 2; i >= (cap === "round" ? 1 : 0); i -= 1) polygon.push(right[i]!);
  return polygon;
}
