// Deterministic procedural brush texture tiles.
// @experimental — may change in any minor release.

import { hash32, latticeNoise, lerp } from "./math";
import type { InkBrushDefinition, InkTextureSet } from "./types";

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-9, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function periodicValueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const x0 = positiveModulo(xi, period);
  const x1 = positiveModulo(xi + 1, period);
  const a = latticeNoise(x0, yi, seed);
  const b = latticeNoise(x1, yi, seed);
  const c = latticeNoise(x0, yi + 1, seed);
  const d = latticeNoise(x1, yi + 1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function periodicNoise(x: number, y: number, period: number, seed: number, octaves: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += periodicValueNoise(x * frequency, y * frequency, period * frequency, seed + octave * 1013) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total === 0 ? 0 : sum / total;
}

function alphaAt(
  u: number,
  v: number,
  spec: Extract<InkBrushDefinition["rendering"], { readonly kind: "texture" }>["texture"],
  seed: number,
): number {
  const edgeJitter = (periodicNoise(u * 5, 19.7, 5, seed + 31, 2) - 0.5) * spec.edgeNoise;
  const edgePosition = Math.min(1.25, Math.abs(v) + edgeJitter * 0.24);
  const edgeStart = Math.max(0.05, 1 - spec.edgeFade);
  const body = 1 - smoothstep(edgeStart, 1.08, edgePosition);

  const grainNoise = periodicNoise(u * 11, v * 8 + 13.1, 11, seed + 101, 3);
  const clumpNoise = periodicNoise(u * 4, v * 2.8 + 7.3, 4, seed + 211, 2);
  const fiberNoise = periodicNoise(u * 2, v * 18 + 3.7, 2, seed + 307, 2);
  const brokenNoise = periodicNoise(u * 7, v * 4.5 + 41.2, 7, seed + 401, 2);

  const granular = lerp(1, grainNoise * 1.45, spec.grain);
  const clumps = lerp(1, 0.42 + clumpNoise * 1.05, spec.grain * 0.72);
  const fibers = lerp(1, Math.pow(fiberNoise, 1.7) * 1.55, spec.fiber);
  const broken = lerp(1, smoothstep(0.2, 0.86, brokenNoise) * 1.2, Math.max(spec.grain, spec.fiber) * (1 - spec.density));

  const centerLift = 0.82 + (1 - Math.abs(v)) * 0.18;
  const alpha = spec.density * body * granular * clumps * fibers * broken * centerLift;
  return Math.min(1, Math.max(0, alpha));
}

function makeTile(
  width: number,
  height: number,
  spec: Extract<InkBrushDefinition["rendering"], { readonly kind: "texture" }>["texture"],
  seed: number,
): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    const v = ((y + 0.5) / height) * 2 - 1;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const fine = latticeNoise(x, y, seed) * 0.08;
      data[y * width + x] = Math.round(Math.min(1, alphaAt(u, v, spec, seed) + fine - 0.04) * 255);
    }
  }
  return { width, height, data };
}

/**
 * Generate all normal and small-width texture variants for a texture brush.
 * Tile x coordinates are periodic, so consecutive stamps join without a visible seam.
 */
export function generateInkTextures(brush: InkBrushDefinition, seed = 1): InkTextureSet {
  if (brush.rendering.kind !== "texture") {
    return { brush: brush.id, tiles: [], smallTiles: [] };
  }
  const spec = brush.rendering.texture;
  const tiles = [];
  for (let i = 0; i < Math.max(1, spec.variants); i += 1) {
    tiles.push(makeTile(160, 40, spec, hash32(seed + i * 104729)));
  }
  const smallTiles = [];
  for (let i = 0; i < Math.max(1, spec.smallVariants); i += 1) {
    smallTiles.push(makeTile(112, 32, spec, hash32(seed + 5011 + i * 104729)));
  }
  return { brush: brush.id, tiles, smallTiles };
}
