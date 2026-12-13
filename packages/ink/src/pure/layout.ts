// Stroke tiling and renderer-independent paint-plan construction.
// @experimental — may change in any minor release.

import { hash32, lerp } from "./math";
import { vectorInkOutline } from "./outline";
import { synthesizeInkSamples } from "./synthesize";
import type { InkBrushDefinition, InkInputPoint, InkLineEndInstance, InkPaintPlan, InkPolygon, InkSample, InkStamp, InkStroke } from "./types";

export function sampleInkAtDistance(samples: readonly InkSample[], distance: number): InkSample {
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  if (distance <= first.distance) return first;
  if (distance >= last.distance) return last;
  let high = 1;
  while (high < samples.length - 1 && samples[high]!.distance < distance) high += 1;
  const after = samples[high]!;
  const before = samples[high - 1]!;
  const span = after.distance - before.distance;
  const t = span <= 0 ? 0 : (distance - before.distance) / span;
  return {
    ...after,
    x: lerp(before.x, after.x, t),
    y: lerp(before.y, after.y, t),
    force: lerp(before.force, after.force, t),
    altitude: lerp(before.altitude, after.altitude, t),
    velocity: lerp(before.velocity, after.velocity, t),
    direction: lerp(before.direction, after.direction, t),
    radius: lerp(before.radius, after.radius, t),
    radius2: lerp(before.radius2, after.radius2, t),
    opacity: lerp(before.opacity, after.opacity, t),
    aspectRatio: lerp(before.aspectRatio, after.aspectRatio, t),
    edgeWidth: lerp(before.edgeWidth, after.edgeWidth, t),
    threshold: lerp(before.threshold, after.threshold, t),
    distance,
  };
}

function tangentAt(samples: readonly InkSample[], indexSample: InkSample): number {
  if (samples.length < 2) return 0;
  let before = samples[0]!;
  let after = samples[samples.length - 1]!;
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i]!.distance <= indexSample.distance) before = samples[i]!;
    if (samples[i]!.distance >= indexSample.distance) {
      after = samples[i]!;
      break;
    }
  }
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  if (Math.hypot(dx, dy) < 1e-9) {
    const first = samples[0]!;
    const second = samples[1]!;
    return Math.atan2(second.y - first.y, second.x - first.x);
  }
  return Math.atan2(dy, dx);
}

/** Tile texture stamps along a synthesized stroke, butt-joined by arc length. */
export function textureInkStamps(samples: readonly InkSample[], brush: InkBrushDefinition, seed: number, nominalWidth: number): readonly InkStamp[] {
  if (samples.length === 0 || brush.rendering.kind !== "texture") return [];
  const spec = brush.rendering.texture;
  const total = samples[samples.length - 1]!.distance;
  const width = Math.max(0.5, nominalWidth);
  const small = width < spec.smallWidthThreshold;
  const ratio = small ? spec.smallTileRatio : spec.tileRatio;
  const variantCount = Math.max(1, small ? spec.smallVariants : spec.variants);

  const makeStamp = (startDistance: number, length: number, role: InkStamp["role"], variant: number): InkStamp => {
    const centerDistance = Math.max(0, Math.min(total, startDistance + length / 2));
    const sample = sampleInkAtDistance(samples, centerDistance);
    return {
      x: sample.x,
      y: sample.y,
      angle: tangentAt(samples, sample),
      length,
      width: Math.max(0.5, sample.radius * 2),
      opacity: sample.opacity,
      variant,
      small,
      maskOffset: spec.maskMovement === 0 ? 0 : (sample.distance / Math.max(1, width)) * spec.maskMovement,
      rotation: spec.randomRotation ? (hash32(seed + Math.round(startDistance * 17)) / 0xffffffff) * Math.PI * 2 : 0,
      role,
      startDistance,
      endDistance: startDistance + length,
      textureStart: 0,
      textureEnd: 1,
    };
  };

  if (total <= 1e-9) {
    const sample = samples[0]!;
    return [{
      x: sample.x,
      y: sample.y,
      angle: 0,
      length: width * ratio,
      width: Math.max(0.5, sample.radius * 2),
      opacity: sample.opacity,
      variant: 0,
      small,
      maskOffset: 0,
      rotation: 0,
      role: "middle",
      startDistance: 0,
      endDistance: width * ratio,
      textureStart: 0,
      textureEnd: 1,
    }];
  }

  let startLength = spec.startRatio === undefined ? 0 : width * spec.startRatio;
  let endLength = spec.endRatio === undefined ? 0 : width * spec.endRatio;
  if (startLength + endLength > total) {
    const scale = total / Math.max(1e-9, startLength + endLength);
    startLength *= scale;
    endLength *= scale;
  }
  const middleStart = startLength;
  const middleEnd = Math.max(middleStart, total - endLength);
  const middleLength = middleEnd - middleStart;
  const stamps: InkStamp[] = [];
  if (startLength > 0) stamps.push(makeStamp(0, startLength, "start", 0));

  if (middleLength > 0) {
    const nominalTileLength = Math.max(0.5, width * ratio);
    let state = (seed >>> 0) || 1;
    if (spec.fixedTileWidth) {
      let position = middleStart;
      let guard = 0;
      while (position < middleEnd - 1e-6 && guard < 10000) {
        const length = Math.min(nominalTileLength, middleEnd - position);
        const variant = state % variantCount;
        const stamp = makeStamp(position, length, "middle", variant);
        stamps.push({ ...stamp, textureEnd: length / nominalTileLength });
        const oldVariant = state % variantCount;
        let next = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        if (variantCount > 1 && next % variantCount === oldVariant) next = (next + 1) >>> 0;
        state = next;
        position += nominalTileLength;
        guard += 1;
      }
    } else {
      const tileCount = variantCount === 1 ? 1 : Math.max(1, Math.ceil(middleLength / nominalTileLength));
      const tileLength = middleLength / tileCount;
      for (let index = 0; index < tileCount; index += 1) {
        const variant = state % variantCount;
        stamps.push(makeStamp(middleStart + index * tileLength, tileLength, "middle", variant));
        const oldVariant = state % variantCount;
        let next = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        if (variantCount > 1 && next % variantCount === oldVariant) next = (next + 1) >>> 0;
        state = next;
      }
    }
  }

  if (endLength > 0) stamps.push(makeStamp(total - endLength, endLength, "end", 0));
  return stamps;
}

function lineEndInstances(stroke: InkStroke, samples: readonly InkSample[], width: number): readonly InkLineEndInstance[] {
  if (samples.length === 0) return [];
  const result: InkLineEndInstance[] = [];
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  const endKind = stroke.lineEnd;
  const startKind = stroke.startLineEnd;
  if (endKind !== undefined) {
    result.push({ kind: endKind, x: last.x, y: last.y, angle: tangentAt(samples, last), width, atStart: false });
  }
  if (startKind !== undefined) {
    result.push({ kind: startKind, x: first.x, y: first.y, angle: tangentAt(samples, first) + Math.PI, width, atStart: true });
  }
  return result;
}

function boundsOfPlan(
  polygons: readonly InkPolygon[],
  stamps: readonly InkStamp[],
  lineEnds: readonly InkLineEndInstance[],
): { x: number; y: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const polygon of polygons) for (const point of polygon.points) include(point.x, point.y);
  for (const stamp of stamps) {
    const rx = stamp.length / 2;
    const ry = stamp.width / 2;
    const c = Math.abs(Math.cos(stamp.angle));
    const s = Math.abs(Math.sin(stamp.angle));
    const ex = rx * c + ry * s;
    const ey = rx * s + ry * c;
    include(stamp.x - ex, stamp.y - ey);
    include(stamp.x + ex, stamp.y + ey);
  }
  for (const end of lineEnds) {
    include(end.x - end.width * 2, end.y - end.width * 2);
    include(end.x + end.width * 2, end.y + end.width * 2);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Build the complete renderer-independent paint plan for a stroke. */
export function planInkStroke(stroke: InkStroke, brush: InkBrushDefinition): InkPaintPlan {
  const width = Math.min(brush.maxWidth, Math.max(brush.minWidth, stroke.width));
  const samples = synthesizeInkSamples(stroke.points, brush, width);
  const polygons: InkPolygon[] = [];
  const stamps: InkStamp[] = [];
  if (brush.rendering.kind === "vector") {
    const points = vectorInkOutline(samples, brush, width);
    if (points.length > 0) {
      const opacity = samples.reduce((sum, sample) => sum + sample.opacity, 0) / Math.max(1, samples.length);
      polygons.push({ points, opacity });
    }
  } else {
    stamps.push(...textureInkStamps(samples, brush, stroke.seed ?? 1, width));
  }
  const lineEnds = lineEndInstances(stroke, samples, width);
  return {
    brush,
    color: stroke.color,
    width,
    opacity: stroke.opacity ?? 1,
    samples,
    polygons,
    stamps,
    lineEnds,
    bounds: boundsOfPlan(polygons, stamps, lineEnds),
  };
}

/** Convenience wrapper using only raw input points and a brush definition. */
export function planInkPoints(
  points: readonly InkInputPoint[],
  brush: InkBrushDefinition,
  width: number,
  color: string,
  seed = 1,
): InkPaintPlan {
  return planInkStroke({ brush: brush.id, color, width, points, seed }, brush);
}
