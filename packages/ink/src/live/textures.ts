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
  const out = new Float32Array(size * size);
  const lattice = new Float32Array(period * period);
  for (let index = 0; index < lattice.length; index += 1) lattice[index] = hash01(seed, index, 7);
  const at = (x: number, y: number) => lattice[((y % period) + period) % period * period + ((x % period) + period) % period]!;
  for (let y = 0; y < size; y += 1) {
    const fy = (y / size) * period;
    const y0 = Math.floor(fy), ty = smooth(fy - y0);
    for (let x = 0; x < size; x += 1) {
      const fx = (x / size) * period;
      const x0 = Math.floor(fx), tx = smooth(fx - x0);
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out[y * size + x] = top + (bottom - top) * ty;
    }
  }
  return out;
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

/** Dab textures, one atlas per kind: square variants side by side. */
const DAB_SIZE: Readonly<Record<InkStampTexture, number>> = { graphite: 48, wax: 128, wash: 128, washCore: 96, felt: 64, reed: 128, penRibbon: 256, pencilRibbon: 256, crayonRibbon: 256, basicRibbon: 256, basicRoundedRibbon: 256, basicSquareRibbon: 256, chalkRibbon: 256, dryRibbon: 256, featheredRibbon: 256 };
const DAB_VARIANTS: Readonly<Record<InkStampTexture, number>> = { graphite: 16, wax: STAMP_VARIANTS, wash: STAMP_VARIANTS, washCore: 1, felt: STAMP_VARIANTS, reed: 6, penRibbon: 5, pencilRibbon: 6, crayonRibbon: 6, basicRibbon: 1, basicRoundedRibbon: 3, basicSquareRibbon: 3, chalkRibbon: 8, dryRibbon: 1, featheredRibbon: 1 };

function dabAlpha(kind: InkStampTexture, variant: number, size: number): (x: number, y: number) => number {
  const seed = 100 + variant * 17 + { graphite: 0, wax: 1000, wash: 2000, washCore: 2500, felt: 3000, reed: 4000, penRibbon: 5000, pencilRibbon: 6000, crayonRibbon: 8000, basicRibbon: 9000, basicRoundedRibbon: 10000, basicSquareRibbon: 11000, chalkRibbon: 12000, dryRibbon: 13000, featheredRibbon: 14000 }[kind];
  const rim = tiledNoise(64, 8, seed);
  const grain = tiledNoise(size, kind === "graphite" ? 10 : 18, seed + 1);
  const broad = tiledNoise(size, kind === "wax" ? 5 : 7, seed + 2);
  const fine = tiledNoise(size, 48, seed + 3);
  const rimAt = (angle: number) => rim[Math.floor(((angle / (Math.PI * 2) + 1) % 1) * 63)]!;
  const washPhase2 = hash01(seed, 71, 8) * Math.PI * 2;
  const washPhase3 = hash01(seed, 72, 8) * Math.PI * 2;
  const washPhase5 = hash01(seed, 73, 8) * Math.PI * 2;
  const washPhase7 = hash01(seed, 74, 8) * Math.PI * 2;
  const washPhase11 = hash01(seed, 75, 8) * Math.PI * 2;
  const washLobes = (angle: number) => 1 + 0.19 * Math.cos(angle * 2 + washPhase2) + 0.12 * Math.cos(angle * 3 + washPhase3) + 0.07 * Math.cos(angle * 5 + washPhase5) + 0.04 * Math.cos(angle * 7 + washPhase7) + 0.025 * Math.cos(angle * 11 + washPhase11);
  return (x, y) => {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
    const r = Math.hypot(u, v) * 2;
    const angle = Math.atan2(v, u);
    const at = y * size + x;
    if (kind === "felt") {
      // A dense rounded highlighter particle: flat in the middle, softly capped at its ends, with
      // only low-frequency fibre unevenness. The stroke shape comes from the particle rectangle.
      const end = smooth(clamp01((0.5 - Math.abs(u)) * 7));
      const side = smooth(clamp01((0.5 - Math.abs(v)) * 18));
      const fibre = 0.86 + 0.1 * broad[at]! + 0.04 * grain[at]!;
      return end * (0.55 + 0.45 * side) * fibre;
    }
    if (kind === "reed") {
      // Each reed variant is a broad strip across the nib, not a single hair: mostly opaque,
      // vertically fibred, and torn unevenly at its upper and lower edges.
      const along = x / size;
      const centre = (bands(along, seed) - 0.5) * 0.1;
      const torn = (bands((along + 0.37) % 1, seed + 5) - 0.5) * 0.16;
      const half = 0.45 + (bands((along + 0.73) % 1, seed + 9) - 0.5) * 0.06 + torn;
      const fibre = smooth(clamp01((half - Math.abs(v - centre)) * 9));
      const stripeKnots = 43;
      const stripeAt = along * stripeKnots;
      const stripeIndex = Math.floor(stripeAt);
      const stripeMix = smooth(stripeAt - stripeIndex);
      const stripeNoise = (k: number) => hash01(seed + 31, k, 27);
      const stripe = stripeNoise(stripeIndex) + (stripeNoise(stripeIndex + 1) - stripeNoise(stripeIndex)) * stripeMix;
      const blotch = broad[at]! * 0.58 + grain[at]! * 0.28 + fine[at]! * 0.14;
      const end = smooth(clamp01((0.52 - Math.abs(u)) * 28));
      return fibre * end * (0.76 + 0.2 * stripe) * (0.88 + 0.12 * blotch);
    }
    if (kind === "graphite") {
      // Sparse graphite grains in a small cell. Most pixels are empty; pressure and overlap, not a
      // solid disc, build the line.
      const edge = clamp01((0.9 + (rimAt(angle) - 0.5) * 0.24 - r) * 5);
      const cluster = smooth(clamp01((broad[at]! - 0.32) / 0.3));
      const speck = smooth(clamp01((grain[at]! * 0.62 + fine[at]! * 0.38 - 0.58) / 0.2));
      return edge * cluster * speck * (0.45 + hash01(seed, at, 3) * 0.55);
    }
    if (kind === "wax") {
      // Crayon deposit is clumpy rather than a soft disc: broad wax flecks, torn holes and a
      // ragged rim. Many closely spaced, randomly rotated impressions merge into a continuous body.
      const nick = (hash01(seed, Math.floor((angle + Math.PI) * 18), 7) - 0.5) * 0.18;
      const edge = smooth(clamp01((0.88 + (rimAt(angle) - 0.5) * 0.28 + nick - r) * 10));
      // Broad scored wax marks. The fixed diagonal coordinates are harmless because each stamp is
      // randomly rotated; what matters is that the holes are long torn shapes, not uniform specks.
      const along = u * 0.82 + v * 0.57;
      const across = -u * 0.57 + v * 0.82;
      const wave = 0.5 + 0.5 * Math.cos((along * 1.45 + (broad[at]! - 0.5) * 1.25 + across * 0.28) * Math.PI * 2);
      const streak = smooth(clamp01((wave - 0.34) / 0.38));
      const clot = smooth(clamp01((broad[at]! * 0.86 + grain[at]! * 0.14 - 0.42) / 0.28));
      const pit = smooth(clamp01((fine[at]! - 0.34) / 0.4));
      return edge * streak * clot * (0.48 + 0.52 * pit);
    }
    if (kind === "washCore") {
      // Watercolour's secondary particle is the dense pool underneath the granular primary wash:
      // nearly solid through the centre, with only a slightly uneven perimeter.
      const boundary = 0.8 + (rimAt(angle) - 0.5) * 0.1 + (broad[at]! - 0.5) * 0.06 + (grain[at]! - 0.5) * 0.025;
      const inside = smooth(clamp01((boundary - r) * 9));
      return inside * (0.985 + 0.015 * grain[at]!);
    }
    // Watercolour: a dense, uneven pool with a cauliflower rim. Its centre stays strong while the
    // boundary breaks into lobes, so overlapping washes darken without becoming a hard-edged disc.
    // The pool is not circular: a few large lobes and smaller hairs break the outline.
    // Because every stamp is randomly rotated, those lobes keep overlaps from reading as scallops.
    const squash = Math.hypot(u * 1.16, v * 0.88) / Math.max(1e-6, Math.hypot(u, v));
    const boundary = 0.93 * washLobes(angle) + (rimAt(angle) - 0.5) * 0.19 + (broad[at]! - 0.5) * 0.09 + (grain[at]! - 0.5) * 0.06;
    const inside = smooth(clamp01((boundary - r * squash) * 9));
    const core = 0.94 + 0.05 * smooth(clamp01((grain[at]! - 0.2) / 0.55)) + 0.02 * broad[at]!;
    const rimProximity = smooth(clamp01((r - 0.58) / 0.22));
    const fibres = 1 - 0.28 * rimProximity * smooth(clamp01((fine[at]! - 0.28) / 0.48));
    return inside * core * fibres;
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


/** A repeating world-space particle mask, white where the mask leaves pigment untouched. */
export function maskTexture(factory: InkCanvasFactory, kind: InkMaskTexture, depth = 1): InkCanvas {
  const level = Math.round(Math.min(1, Math.max(0, depth)) * 100) / 100;
  return cached(factory, `mask:${kind}:${level}`, () => {
    const broad = tiledNoise(PAPER, 5, kind === "crayonMask" ? 510 : 610);
    const middle = tiledNoise(PAPER, 21, kind === "crayonMask" ? 511 : 611);
    const fine = tiledNoise(PAPER, 83, kind === "crayonMask" ? 512 : 612);
    return toCanvas(factory, PAPER, PAPER, (x, y) => {
      const at = y * PAPER + x;
      if (kind === "crayonMask") {
        const cloudy = broad[at]! * 0.42 + middle[at]! * 0.34 + fine[at]! * 0.24;
        const pits = smooth(clamp01((cloudy - 0.18) / 0.62));
        return (1 - level) + level * (0.015 + 0.43 * pits * pits);
      }
      const u = x / PAPER, v = y / PAPER;
      const scratch = (angle: number, frequency: number, phase: number, width: number) => {
        const projection = u * Math.cos(angle) + v * Math.sin(angle);
        const cross = -u * Math.sin(angle) + v * Math.cos(angle);
        const wander = (broad[at]! - 0.5) * 2.8 + (middle[at]! - 0.5) * 1.2;
        const wave = 0.5 + 0.5 * Math.cos((projection * frequency + wander + phase) * Math.PI * 2);
        const broken = smooth(clamp01((middle[at]! * 0.6 + fine[at]! * 0.4 + cross * 0.04 - 0.18) / 0.56));
        return Math.pow(wave, width) * broken;
      };
      const dark = scratch(0.22, 31, 0.4, 15) * 0.32 + scratch(-0.31, 41, 1.7, 18) * 0.25 + scratch(1.08, 24, 2.8, 13) * 0.2 + scratch(-1.24, 19, 0.9, 16) * 0.16;
      const light = scratch(0.84, 27, 2.1, 22) * 0.13 + scratch(-0.72, 35, 0.2, 20) * 0.1;
      const uneven = broad[at]! * 0.45 + middle[at]! * 0.35 + fine[at]! * 0.2;
      const scratched = 0.46 + ((0.51 - dark + light + (uneven - 0.5) * 0.18) - 0.46) * 1.8;
      return (1 - level) + level * clamp01(scratched);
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
    return toCanvas(factory, size * count, size, (x, y) => variants[Math.floor(x / size)]!(x % size, y));
  });
  return { canvas, size, variants: count };
}

/** How many variants a procedural dab atlas carries. */
export function dabVariantCount(kind: InkStampTexture): number {
  return DAB_VARIANTS[kind];
}

/** World units one paper texel covers is a brush setting; this is the texel count of the tile. */
export const PAPER_TEXELS = PAPER;
