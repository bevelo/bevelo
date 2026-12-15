import { hash01 } from "../pure/random";
import { STAMP_VARIANTS } from "../pure/stamps";
import type { InkGrain, InkMaskTexture, InkStampTexture } from "../pure/brushes";
import { context2d, type InkCanvas, type InkCanvasFactory } from "./surface";
import { VECTOR_RIBBONS, type VectorRibbonSection } from "./vector-ribbons";

// Paper tooth, particle textures and vector ribbon atlases. They are generated
// once per factory from fixed seeds, so every stroke on every machine gets the same grain.

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Value noise that tiles: the lattice wraps every `period` cells, so the texture repeats without a
 * seam when a pattern repeats it.
 */
function tiledNoise(size: number, period: number, seed: number): Float32Array {
  return tiledNoiseXY(size, period, period, seed);
}

/** Value noise with independent horizontal and vertical periods, still tileable in both axes. */
function tiledNoiseXY(size: number, periodX: number, periodY: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const lattice = new Float32Array(periodX * periodY);
  for (let index = 0; index < lattice.length; index += 1) lattice[index] = hash01(seed, index, 7);
  const at = (x: number, y: number) => lattice[((y % periodY) + periodY) % periodY * periodX + ((x % periodX) + periodX) % periodX]!;
  for (let y = 0; y < size; y += 1) {
    const fy = (y / size) * periodY;
    const y0 = Math.floor(fy), ty = smooth(fy - y0);
    for (let x = 0; x < size; x += 1) {
      const fx = (x / size) * periodX;
      const x0 = Math.floor(fx), tx = smooth(fx - x0);
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out[y * size + x] = top + (bottom - top) * ty;
    }
  }
  return out;
}

function sampleNoise(field: Float32Array, size: number, x: number, y: number): number {
  const clampedX = Math.min(size - 1.001, Math.max(0, x));
  const clampedY = Math.min(size - 1.001, Math.max(0, y));
  const x0 = Math.floor(clampedX), y0 = Math.floor(clampedY);
  const tx = clampedX - x0, ty = clampedY - y0;
  const row = y0 * size + x0;
  const top = field[row]! + (field[row + 1]! - field[row]!) * tx;
  const bottom = field[row + size]! + (field[row + size + 1]! - field[row + size]!) * tx;
  return top + (bottom - top) * ty;
}

function sampleNoiseWrapped(field: Float32Array, size: number, x: number, y: number): number {
  const wrappedX = ((x % size) + size) % size;
  const wrappedY = ((y % size) + size) % size;
  const x0 = Math.floor(wrappedX), y0 = Math.floor(wrappedY);
  const x1 = (x0 + 1) % size, y1 = (y0 + 1) % size;
  const tx = wrappedX - x0, ty = wrappedY - y0;
  const top = field[y0 * size + x0]! + (field[y0 * size + x1]! - field[y0 * size + x0]!) * tx;
  const bottom = field[y1 * size + x0]! + (field[y1 * size + x1]! - field[y1 * size + x0]!) * tx;
  return top + (bottom - top) * ty;
}

function toCanvas(factory: InkCanvasFactory, width: number, height: number, alpha: (x: number, y: number) => number): InkCanvas {
  const canvas = factory(width, height);
  const ctx = context2d(canvas);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      data[at] = 255; data[at + 1] = 255; data[at + 2] = 255;
      data[at + 3] = Math.round(clamp01(alpha(x, y)) * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

const PAPER = 256;

/** The paper's height fields, 0 in the valleys and 1 on the peaks, by softness. */
const paperHeights = new Map<number, Float32Array>();

function paperField(softness: number): Float32Array {
  const known = paperHeights.get(softness);
  if (known !== undefined) return known;
  const broad = tiledNoise(PAPER, 6, 11);
  const middle = tiledNoise(PAPER, 24, 12);
  const fine = tiledNoise(PAPER, 96, 13);
  const field = new Float32Array(PAPER * PAPER);
  for (let index = 0; index < field.length; index += 1) {
    // Fine tooth gathered into patches: the middle term decides where the valleys cluster, so
    // pigment skips in irregular clumps instead of an even speckle. A broad term strong enough to
    // see reads as clouds, not as paper.
    // Soft paper loses most of the per-texel noise, so its valleys join into blotches instead of
    // scattering as single-texel specks.
    const speck = 0.4 * (1 - softness * 0.85);
    const total = 0.6 + speck;
    const value = (broad[index]! * 0.05 + middle[index]! * 0.2 + fine[index]! * 0.35 + hash01(14, index) * speck) / total;
    field[index] = smooth(clamp01((value - 0.28) / 0.44));
  }
  paperHeights.set(softness, field);
  return field;
}

/** Periodic smooth noise around a unit circle. */
function angularNoise(angle: number, knots: number, seed: number): number {
  const at = (((angle / (Math.PI * 2)) % 1 + 1) % 1) * knots;
  const index = Math.floor(at);
  const mix = smooth(at - index);
  const knot = (k: number) => hash01(seed, ((k % knots) + knots) % knots, 29);
  return knot(index) + (knot(index + 1) - knot(index)) * mix;
}

/** Smooth noise along 0..1 with eleven knots, for bands that run the length of a stroke. */
function bands(t: number, seed: number): number {
  const knots = 11;
  const at = t * knots;
  const i = Math.floor(at);
  const f = at - i;
  const s = f * f * (3 - 2 * f);
  // Variants differ a little in where the bands fall, so they are steady without being identical.
  const knot = (k: number) => hash01(4000, k, 21) * 0.8 + hash01(Math.round(seed * 100), k, 22) * 0.2;
  return knot(i) + (knot(i + 1) - knot(i)) * s;
}

/** Dab textures, one atlas per kind; particle variants stack vertically, ribbon variants stay side by side. */
const DAB_SIZE: Readonly<Record<InkStampTexture, number>> = { graphite: 16, wax: 512, wash: 486, washCore: 198, felt: 64, reed: 256, penRibbon: 256, pencilRibbon: 256, crayonRibbon: 256, basicRibbon: 256, basicRoundedRibbon: 256, basicSquareRibbon: 256, chalkRibbon: 256, dryRibbon: 256, featheredRibbon: 256 };
const DAB_VARIANTS: Readonly<Record<InkStampTexture, number>> = { graphite: 16, wax: 1, wash: 1, washCore: 1, felt: STAMP_VARIANTS, reed: 6, penRibbon: 5, pencilRibbon: 6, crayonRibbon: 6, basicRibbon: 1, basicRoundedRibbon: 3, basicSquareRibbon: 3, chalkRibbon: 8, dryRibbon: 1, featheredRibbon: 1 };


// Piecewise tone anchors measured from the reference particle distribution; they shape the
// generated noise without embedding that texture.
const WAX_INPUT = [0, 0, 0, 0, 0, 0.01569, 0.03137, 0.0549, 0.10588, 0.17255, 0.24314, 0.31373, 0.36863, 0.42353, 0.48627, 0.56863, 0.91765] as const;
const WAX_OUTPUT = [0, 0, 0, 0, 0, 0, 0, 0, 0.003922, 0.03922, 0.1412, 0.2706, 0.3961, 0.5176, 0.6314, 0.7294, 0.9529] as const;

function dabAlpha(kind: InkStampTexture, variant: number, size: number): (x: number, y: number) => number {
  const seed = 100 + variant * 17 + { graphite: 0, wax: 1000, wash: 2000, washCore: 2500, felt: 3000, reed: 4000, penRibbon: 5000, pencilRibbon: 6000, crayonRibbon: 8000, basicRibbon: 9000, basicRoundedRibbon: 10000, basicSquareRibbon: 11000, chalkRibbon: 12000, dryRibbon: 13000, featheredRibbon: 14000 }[kind];
  const rim = tiledNoise(64, 8, seed);
  const detail = Math.max(1, size / 128);
  const grain = tiledNoise(size, Math.max(2, Math.round((kind === "graphite" ? 10 : 18) * detail)), seed + 1);
  const broad = tiledNoise(size, Math.max(2, Math.round((kind === "wax" ? 9 : 7) * detail)), seed + 2);
  const fine = tiledNoise(size, Math.max(2, Math.round(48 * detail)), seed + 3);
  const fibredCloud = tiledNoiseXY(size, kind === "reed" ? 8 : 6, kind === "reed" ? 3 : 2, seed + 4);
  const fibreLines = tiledNoiseXY(size, kind === "reed" ? 16 : 4, kind === "reed" ? 4 : 12, seed + 5);
  const waxStreak = tiledNoiseXY(size, 12, 96, seed + 9);
  const rimAt = (angle: number) => rim[Math.floor(((angle / (Math.PI * 2) + 1) % 1) * 63)]!;
  const washPhase2 = hash01(seed, 71, 8) * Math.PI * 2;
  const washPhase3 = hash01(seed, 72, 8) * Math.PI * 2;
  const washPhase5 = hash01(seed, 73, 8) * Math.PI * 2;
  const washPhase7 = hash01(seed, 74, 8) * Math.PI * 2;
  const washPhase11 = hash01(seed, 75, 8) * Math.PI * 2;
  const washLobes = (angle: number) => 1 + 0.08 * Math.cos(angle * 2 + washPhase2) + 0.05 * Math.cos(angle * 3 + washPhase3) + 0.035 * Math.cos(angle * 5 + washPhase5) + 0.025 * Math.cos(angle * 7 + washPhase7) + 0.018 * Math.cos(angle * 11 + washPhase11);
  return (x, y) => {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
    const r = Math.hypot(u, v) * 2;
    const angle = Math.atan2(v, u);
    const at = y * size + x;
    if (kind === "felt") {
      // A horizontal capsule with fibrous lengthwise unevenness. Its interior stays below full
      // white; the separate particle opacity supplies the marker's translucent deposit.
      const radius = 0.35;
      const aspect = 8 / 3;
      const qx = Math.max(0, Math.abs(u * aspect) - (0.5 * aspect - radius));
      const capsule = 1 - smooth(clamp01((Math.hypot(qx, v) / radius - 0.86) / 0.14));
      const fibre = 0.68 + (fibreLines[at]! - 0.5) * 0.12 + (broad[at]! - 0.5) * 0.06 + (fine[at]! - 0.5) * 0.04;
      return capsule * clamp01(fibre);
    }
    if (kind === "reed") {
      // Each reed variant is a broad, cloudy strip across the nib: mostly opaque through the
      // middle, torn unevenly at its upper and lower edges, with slow tonal drift along its length.
      const along = x / size;
      const centre = (bands(along, seed) - 0.5) * 0.08;
      const twist = 0.48;
      const twistCos = Math.cos(twist), twistSin = Math.sin(twist);
      const centredX = x - size * 0.5, centredY = y - size * 0.5;
      const cloudyX = centredX * twistCos + centredY * twistSin + size * 0.5;
      const cloudyY = -centredX * twistSin + centredY * twistCos + size * 0.5;
      const cloudy = sampleNoise(fibredCloud, size, cloudyX, cloudyY) * 0.72 + sampleNoise(fibredCloud, size, size - cloudyY, cloudyX) * 0.28;
      const torn = (bands((along + 0.37) % 1, seed + 5) - 0.5) * 0.11 + (cloudy - 0.5) * 0.075 + (grain[at]! - 0.5) * 0.02 + (fine[at]! - 0.5) * 0.015;
      const half = 0.39 + (bands((along + 0.73) % 1, seed + 9) - 0.5) * 0.05 + torn;
      const fibre = smooth(clamp01((half - Math.abs(v - centre)) * 11));
      const shadow = smooth(clamp01((0.72 - cloudy) / 0.45)) * 0.02;
      const fibreTone = (fibreLines[at]! - 0.5) * 0.035 + (fine[at]! - 0.5) * 0.015 + (grain[at]! - 0.5) * 0.01;
      let groove = 0;
      for (let grooveIndex = 0; grooveIndex < 14; grooveIndex += 1) {
        const position = (hash01(seed, grooveIndex, 81) - 0.5) * 0.92;
        const width = 0.0015 + hash01(seed, grooveIndex, 82) * 0.004;
        const depth = 0.012 + hash01(seed, grooveIndex, 83) * 0.055;
        const drift = (hash01(seed, grooveIndex, 84) - 0.5) * 0.035 * v;
        groove = Math.max(groove, smooth(clamp01((width - Math.abs(u - position - drift)) / width)) * depth * (0.55 + fibreLines[at]! * 0.45));
      }
      const end = 0.85 + 0.15 * smooth(clamp01((0.52 - Math.abs(u)) * 28));
      return fibre * end * clamp01(0.95 - shadow + fibreTone - groove * 0.3);
    }
    if (kind === "graphite") {
      // Graphite is a small cluster of separate mineral grains. Each variant places those grains
      // asymmetrically; overlap between many impressions builds the dark centre of the stroke.
      let graphite = 0;
      const grains = 4 + Math.floor(hash01(seed, 0, 41) * 3);
      for (let grainIndex = 0; grainIndex < grains; grainIndex += 1) {
        const cx = (hash01(seed, grainIndex, 42) - 0.5) * 0.52;
        const cy = (hash01(seed, grainIndex, 43) - 0.5) * 0.52;
        const radius = 0.09 + hash01(seed, grainIndex, 44) * 0.13;
        const wobble = (rimAt(angle + hash01(seed, grainIndex, 45) * Math.PI * 2) - 0.5) * 0.08;
        const distance = Math.hypot(u - cx, v - cy);
        const grainShape = smooth(clamp01((radius + wobble - distance) / (radius * 0.72)));
        const strength = 0.78 + hash01(seed, grainIndex, 46) * 0.22;
        const tooth = 0.66 + (fine[at]! - 0.5) * 0.38 + hash01(seed, at, grainIndex + 47) * 0.32;
        graphite = 1 - (1 - graphite) * (1 - grainShape * strength * clamp01(tooth));
      }
      for (let satelliteIndex = 0; satelliteIndex < 4; satelliteIndex += 1) {
        const cx = (hash01(seed, satelliteIndex, 52) - 0.5) * 1.0;
        const cy = (hash01(seed, satelliteIndex, 53) - 0.5) * 1.0;
        const radius = 0.045 + hash01(seed, satelliteIndex, 54) * 0.055;
        const distance = Math.hypot(u - cx, v - cy);
        const speck = smooth(clamp01((radius - distance) / (radius * 0.8)));
        graphite = 1 - (1 - graphite) * (1 - speck * (0.48 + hash01(seed, satelliteIndex, 55) * 0.32));
      }
      // Keep the measured sparse-cell distribution: mostly empty pixels, controlled mid-tones and
      // a small number of saturated grains.
      return clamp01((graphite < 0.54 ? graphite * 0.69 : 0.373 + (graphite - 0.54) * 0.58 / 0.46) * 1.32);
    }
    if (kind === "wax") {
      // A wax impression is a small angular patch of layered strokes, not a circular cloud.
      // Uneven diagonal strips define the silhouette itself, so the patch can break the texture edge.
      const along = u * 0.82 - v * 0.57;
      const across = u * 0.57 + v * 0.82;
      let coverage = 0;
      for (let strip = 0; strip < 7; strip += 1) {
        const position = (strip / 6 - 0.5) * 0.62 + (hash01(seed, strip, 33) - 0.5) * 0.06;
        const width = 0.14 + hash01(seed, strip, 34) * 0.1;
        const centre = (hash01(seed, strip, 35) - 0.5) * 0.36;
        const length = 0.78 + hash01(seed, strip, 36) * 0.46;
        const wobble = (bands((along * 0.62 + strip * 0.19 + 1) % 1, seed + strip * 7) - 0.5) * 0.09;
        const sideFade = smooth(clamp01((width - Math.abs(across - position - wobble)) / (width * 0.48)));
        const endFade = smooth(clamp01((length * 0.5 - Math.abs(along - centre)) / 0.055));
        const centreWeight = 1 - Math.min(1, Math.abs(strip - 3) / 3) * 0.45;
        const strength = (0.72 + hash01(seed, strip, 37) * 0.28) * centreWeight;
        coverage = 1 - (1 - coverage) * (1 - sideFade * endFade * strength);
      }
      // The reference impression is a cropped patch of broader wax strokes rather than a centred
      // clump, so pigment can reach and cross the texture boundary. Irregular broad holes supply
      // most of the dark structure.
      const broadHole = smooth(clamp01((0.55 - (broad[at]! * 0.55 + fibredCloud[at]! * 0.25 + grain[at]! * 0.2)) / 0.18));
      const streak = sampleNoiseWrapped(waxStreak, size, (along + 0.8) * size / 1.6, (across + 0.8) * size / 1.6);
      const microHole = smooth(clamp01((0.36 - (fine[at]! * 0.42 + streak * 0.3 + hash01(seed, at, 8) * 0.28)) / 0.2));
      const stripGrain = 0.58 + (grain[at]! - 0.5) * 0.14 + (streak - 0.5) * 0.3 + (fine[at]! - 0.5) * 0.12 + hash01(seed, at, 3) * 0.18;
      const separation = smooth(clamp01((0.25 - (0.5 + 0.5 * Math.cos((across * 4.4 + (broad[at]! - 0.5) * 1.8) * Math.PI * 2))) / 0.12));
      const boundary = 0.98 + (rimAt(angle) - 0.5) * 0.16;
      const silhouette = smooth(clamp01((boundary - r) * 20));
      const wax = coverage * silhouette * clamp01(stripGrain) * (1 - separation * 0.42) * (1 - broadHole * 0.78) * (1 - microHole * 0.72);
      return anchored(Math.pow(clamp01((wax - 0.1) / 0.85), 1.1) * 0.953, WAX_INPUT, WAX_OUTPUT);
    }
    if (kind === "washCore") {
      // Watercolour's secondary particle is an almost perfectly dense pool: solid through the
      // centre, with only a small irregularity around its perimeter.
      const boundary = 0.88 + (rimAt(angle) - 0.5) * 0.07 + (broad[at]! - 0.5) * 0.025;
      return smooth(clamp01((boundary - r) * 10));
    }
    // Watercolour: a dense, uneven pool with a cauliflower rim. Its centre stays strong while the
    // boundary breaks into lobes, so overlapping washes darken without becoming a hard-edged disc.
    // The pool is not circular: a few large lobes and smaller hairs break the outline.
    // Because every stamp is randomly rotated, those lobes keep overlaps from reading as scallops.
    const squash = Math.hypot(u * 1.05, v * 0.95) / Math.max(1e-6, Math.hypot(u, v));
    const hairs = 0.014 * Math.cos(angle * 17 + washPhase2 * 1.7) + 0.01 * Math.cos(angle * 23 + washPhase3 * 1.3);
    const boundary = 0.86 * washLobes(angle) + hairs + (rimAt(angle) - 0.5) * 0.08 + (broad[at]! - 0.5) * 0.025 + (grain[at]! - 0.5) * 0.035 + (fine[at]! - 0.5) * 0.07;
    const insideBase = smooth(clamp01((boundary - r * squash) * 14));
    const curl = (angularNoise(angle, 9, seed + 23) - 0.5) * (r - 0.65) * 2.2 + (broad[at]! - 0.5) * 0.25;
    const hairAngle = angle + curl;
    const spokes = angularNoise(hairAngle, 173, seed + 21) * 0.68 + angularNoise(hairAngle, 61, seed + 22) * 0.32;
    const hairNoise = fine[at]! * 0.55 + grain[at]! * 0.45;
    const hairPresence = smooth(clamp01((spokes * 0.65 + hairNoise * 0.35 - 0.48) / 0.2));
    const hairReach = boundary + 0.07 + (spokes - 0.5) * 0.08;
    const hairCoverage = smooth(clamp01((hairReach - r * squash) * 12)) * hairPresence;
    const inside = Math.max(insideBase, hairCoverage * 0.62);
    const cloudShadow = smooth(clamp01((0.45 - (grain[at]! * 0.65 + broad[at]! * 0.35)) / 0.25)) * 0.06;
    const pits = smooth(clamp01((0.28 - (fine[at]! * 0.68 + grain[at]! * 0.32)) / 0.2));
    const core = 0.972 + 0.012 * broad[at]! + (fine[at]! - 0.5) * 0.025 - cloudShadow - pits * 0.2;
    const rimProximity = smooth(clamp01((r - 0.58) / 0.22));
    const fibres = 1 - 0.18 * rimProximity * smooth(clamp01((fine[at]! - 0.28) / 0.48));
    return inside * clamp01(core) * fibres;
  };
}
/** Per-factory texture cache, so a test's fake canvases never leak into real painting. */
const caches = new WeakMap<InkCanvasFactory, Map<string, InkCanvas>>();

function cached(factory: InkCanvasFactory, key: string, make: () => InkCanvas): InkCanvas {
  let cache = caches.get(factory);
  if (cache === undefined) { cache = new Map(); caches.set(factory, cache); }
  let canvas = cache.get(key);
  if (canvas === undefined) { canvas = make(); cache.set(key, canvas); }
  return canvas;
}

/**
 * The paper as an alpha mask for `depth`: 1 everywhere at depth 0, and at depth 1 only the peaks.
 * Used with `destination-in`, it lets pigment stay on the tooth and drop out of the valleys.
 */
export function paperTexture(factory: InkCanvasFactory, grain: InkGrain | undefined): InkCanvas {
  const { depth, softness } = paperLevels(grain);
  return cached(factory, paperKey(grain), () => {
    const field = paperField(softness);
    // Grain is pits, not a tint: the paper takes full ink except in its lowest hollows. Depth sets
    // how deep the waterline sits, so more depth means more pits and a heavily inked stroke stays
    // dark with specks instead of turning evenly grey. Softness widens each pit's shoulder and
    // leaves some ink in its floor, so pits read as grey blotches rather than clean white dots.
    const waterline = 0.06 + depth * 0.3;
    const shoulder = 0.06 + softness * 0.4;
    const floor = softness * 0.3;
    return toCanvas(factory, PAPER, PAPER, (x, y) => depth === 0 ? 1 : floor + (1 - floor) * smooth(clamp01((field[y * PAPER + x]! - waterline) / shoulder + 0.5)));
  });
}

function paperLevels(grain: InkGrain | undefined): { depth: number; softness: number } {
  return {
    depth: Math.round(clamp01(grain?.depth ?? 0) * 20) / 20,
    softness: Math.round(clamp01(grain?.softness ?? 0) * 10) / 10,
  };
}

/** The cache key of the paper `paperTexture` makes for `grain`: equal keys, equal textures. */
export function paperKey(grain: InkGrain | undefined): string {
  const { depth, softness } = paperLevels(grain);
  return `paper:${depth}:${softness}`;
}



function selectOrders(values: Float32Array, orders: readonly number[]): readonly number[] {
  const selected = new Array<number>(orders.length);
  const active = orders.map((_, index) => index);
  const recurse = (low: number, high: number, indices: readonly number[]): void => {
    if (indices.length === 0) return;
    if (low >= high) {
      for (const index of indices) selected[index] = values[low]!;
      return;
    }
    const a = values[low]!, b = values[(low + high) >> 1]!, c = values[high]!;
    const pivot = a < b ? (b < c ? b : Math.max(a, c)) : (a < c ? a : Math.max(b, c));
    let below = low, scan = low, above = high;
    while (scan <= above) {
      const value = values[scan]!;
      if (value < pivot) {
        values[scan] = values[below]!;
        values[below] = value;
        below += 1;
        scan += 1;
      } else if (value > pivot) {
        values[scan] = values[above]!;
        values[above] = value;
        above -= 1;
      } else {
        scan += 1;
      }
    }
    const left: number[] = [], right: number[] = [];
    for (const index of indices) {
      const order = orders[index]!;
      if (order < below) left.push(index);
      else if (order > above) right.push(index);
      else selected[index] = pivot;
    }
    recurse(low, below - 1, left);
    recurse(above + 1, high, right);
  };
  recurse(0, values.length - 1, active);
  return selected;
}

function quantileAnchors(values: Float32Array, count: number): number[] {
  const work = values.slice();
  const positions: [number, number, number][] = [];
  const orderSet = new Set<number>();
  for (let index = 0; index < count; index += 1) {
    const position = index * (work.length - 1) / Math.max(1, count - 1);
    const low = Math.floor(position), high = Math.min(work.length - 1, low + 1);
    positions.push([low, high, position - low]);
    orderSet.add(low);
    orderSet.add(high);
  }
  const orders = [...orderSet].sort((a, b) => a - b);
  const selected = selectOrders(work, orders);
  const byOrder = new Map(orders.map((order, index) => [order, selected[index]!] as const));
  return positions.map(([low, high, fraction]) => byOrder.get(low)! * (1 - fraction) + byOrder.get(high)! * fraction);
}

function anchored(value: number, inputs: readonly number[], outputs: readonly number[]): number {
  if (value <= inputs[0]!) return outputs[0]!;
  for (let index = 1; index < inputs.length; index += 1) {
    if (value <= inputs[index]!) {
      const span = inputs[index]! - inputs[index - 1]!;
      const t = span <= 1e-9 ? 1 : (value - inputs[index - 1]!) / span;
      return outputs[index - 1]! + (outputs[index]! - outputs[index - 1]!) * t;
    }
  }
  return outputs.at(-1)!;
}

// Quantile targets measured from the repeating particle masks.
const CRAYON_MASK_OUTPUT = [0.007843, 0.03529, 0.05882, 0.07843, 0.09804, 0.1176, 0.1333, 0.149, 0.1686, 0.1843, 0.2039, 0.2275, 0.251, 0.2784, 0.3098, 0.3647, 0.6824] as const;
const REED_MASK_OUTPUT = [0.01569, 0.2549, 0.27451, 0.29412, 0.31373, 0.32941, 0.34902, 0.37647, 0.40392, 0.43529, 0.46667, 0.50196, 0.5451, 0.58824, 0.65098, 0.73333, 1] as const;

/** A repeating world-space particle mask, white where the mask leaves pigment untouched. */
export function maskTexture(factory: InkCanvasFactory, kind: InkMaskTexture, depth = 1): InkCanvas {
  const level = Math.round(Math.min(1, Math.max(0, depth)) * 100) / 100;
  return cached(factory, `mask:${kind}:${level}`, () => {
    const size = 512;
    const broad = tiledNoise(size, 5, kind === "crayonMask" ? 510 : 610);
    const middle = tiledNoise(size, kind === "crayonMask" ? 31 : 21, kind === "crayonMask" ? 511 : 611);
    const fine = tiledNoise(size, kind === "crayonMask" ? 192 : 211, kind === "crayonMask" ? 512 : 612);
    const ridgeA = tiledNoiseXY(size, 16, 24, 613);
    const ridgeB = tiledNoiseXY(size, 20, 14, 614);
    const hatchA = tiledNoiseXY(size, 4, 220, 615);
    const hatchB = tiledNoiseXY(size, 5, 240, 616);
    const hatchC = tiledNoiseXY(size, 180, 6, 619);
    const hatchD = tiledNoiseXY(size, 220, 5, 620);
    let crayonPits: Float32Array | undefined;
    let crayonInputs: readonly number[] = CRAYON_MASK_OUTPUT;
    if (kind === "crayonMask") {
      crayonPits = new Float32Array(size * size);
      for (let index = 0; index < crayonPits.length; index += 1) {
        const granular = broad[index]! * 0.17 + middle[index]! * 0.18 + fine[index]! * 0.5 + hash01(514, index) * 0.1;
        crayonPits[index] = granular;
      }
      crayonInputs = quantileAnchors(crayonPits, CRAYON_MASK_OUTPUT.length);
    }
    let reedRaw: Float32Array | undefined;
    let reedInputs: readonly number[] = REED_MASK_OUTPUT;
    if (kind === "reedMask") {
      reedRaw = new Float32Array(size * size);
      const rotatedAt = (field: Float32Array, angle: number, x: number, y: number): number => {
        const centredX = x - size * 0.5, centredY = y - size * 0.5;
        const c = Math.cos(angle), s = Math.sin(angle);
        return sampleNoiseWrapped(field, size, centredX * c + centredY * s + size * 0.5, -centredX * s + centredY * c + size * 0.5);
      };
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const at = y * size + x;
          const ridge1 = rotatedAt(ridgeA, 0.52, x, y);
          const ridge2 = rotatedAt(ridgeB, -0.86, x, y);
          const ridge3 = rotatedAt(ridgeA, 1.28, x, y);
          const gouge =
            (1 - smooth(clamp01((Math.abs(ridge1 - 0.52) - 0.004) / 0.025))) * 0.45 +
            (1 - smooth(clamp01((Math.abs(ridge2 - 0.48) - 0.003) / 0.02))) * 0.35 +
            (1 - smooth(clamp01((Math.abs(ridge3 - 0.56) - 0.002) / 0.018))) * 0.25;
          const fibre1 = rotatedAt(hatchA, 0.1, x, y);
          const fibre2 = rotatedAt(hatchB, -0.16, x, y);
          const fibre3 = rotatedAt(hatchC, 0.82, x, y);
          const fibre4 = rotatedAt(hatchD, -0.05, x, y);
          const cross = fibre1 * 0.12 + fibre2 * 0.12 + fibre3 * 0.2 + fibre4 * 0.5;
          const peak = Math.max(fibre1, fibre2, fibre3, fibre4);
          reedRaw[at] = cross * 0.25 + peak * 0.08 + fine[at]! * 0.3 + broad[at]! * 0.12 + hash01(617, at) * 0.15 - gouge * 0.55;
        }
      }
      reedInputs = quantileAnchors(reedRaw, REED_MASK_OUTPUT.length);
    }
    return toCanvas(factory, size, size, (x, y) => {
      const at = y * size + x;
      if (kind === "crayonMask") {
        return (1 - level) + level * anchored(crayonPits![at]!, crayonInputs, CRAYON_MASK_OUTPUT);
      }
      return (1 - level) + level * anchored(reedRaw![at]!, reedInputs, REED_MASK_OUTPUT);
    });
  });
}

/** The atlas for a dab texture, and the side of one variant in it. */
export function dabAtlas(factory: InkCanvasFactory, kind: InkStampTexture): { readonly canvas: InkCanvas; readonly size: number; readonly variants: number } {
  const size = DAB_SIZE[kind];
  const count = DAB_VARIANTS[kind];
  const canvas = cached(factory, `dab:${kind}`, () => {
    if (Object.hasOwn(VECTOR_RIBBONS, kind)) {
      const ribbon = VECTOR_RIBBONS[kind as keyof typeof VECTOR_RIBBONS];
      const sections: VectorRibbonSection[] = [...ribbon.sections, ...ribbon.smallSections];
      if ("startSection" in ribbon) sections.push(ribbon.startSection);
      if ("endSection" in ribbon) sections.push(ribbon.endSection);
      const vector = factory(size * count, size);
      const ctx = context2d(vector);
      ctx.fillStyle = "#fff";
      sections.forEach((section, variant) => {
        const [x, y, width, height] = section.bounds;
        ctx.setTransform(size / width, 0, 0, size / height, variant * size - x * size / width, -y * size / height);
        ctx.fill(new Path2D(section.path));
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return vector;
    }
    const variants = Array.from({ length: count }, (_, variant) => dabAlpha(kind, variant, size));
    // The particle kernel indexes variants along texture V: x stays 0..1 while each variant owns
    // a horizontal band of the atlas. Vector ribbons keep side-by-side variants because their
    // long middle sections are sliced along U instead.
    return toCanvas(factory, size, size * count, (x, y) => variants[Math.floor(y / size)]!(x, y % size));
  });
  return { canvas, size, variants: count };
}

/** Whether the atlas stacks variants vertically, as particle textures do. */
export function dabAtlasVertical(kind: InkStampTexture): boolean {
  return !Object.hasOwn(VECTOR_RIBBONS, kind);
}

/** How many variants a procedural dab atlas carries. */
export function dabVariantCount(kind: InkStampTexture): number {
  return DAB_VARIANTS[kind];
}

/** World units one paper texel covers is a brush setting; this is the texel count of the tile. */
export const PAPER_TEXELS = PAPER;
