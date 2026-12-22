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

function sampleTile(field: Float32Array, size: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const wrap = (v: number) => ((v % size) + size) % size;
  const at = (ix: number, iy: number) => field[wrap(iy) * size + wrap(ix)]!;
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty;
}

function toCanvas(factory: InkCanvasFactory, width: number, height: number, alpha: (x: number, y: number) => number): InkCanvas {
  const canvas = factory(width, height);
  const ctx = context2d(canvas, { willReadFrequently: true });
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
  generated.set(canvas, image);
  return canvas;
}

/**
 * The pixels each texture was generated from. Textures are cached for the life of the page, so
 * reading one back from a canvas whose GPU memory was lost would keep it blank until a reload.
 */
const generated = new WeakMap<InkCanvas, ImageData>();

export function texturePixels(canvas: InkCanvas): ImageData | undefined {
  return generated.get(canvas);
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
const DAB_VARIANTS: Readonly<Record<InkStampTexture, number>> = { graphite: 16, wax: 1, wash: STAMP_VARIANTS, washCore: 1, felt: STAMP_VARIANTS, reed: 6, penRibbon: 5, pencilRibbon: 6, crayonRibbon: 6, basicRibbon: 1, basicRoundedRibbon: 3, basicSquareRibbon: 3, chalkRibbon: 8, dryRibbon: 1, featheredRibbon: 1 };

function dabAlpha(kind: InkStampTexture, variant: number, size: number): (x: number, y: number) => number {
  const seed = 100 + variant * 17 + { graphite: 0, wax: 1000, wash: 2000, washCore: 2500, felt: 3000, reed: 4000, penRibbon: 5000, pencilRibbon: 6000, crayonRibbon: 8000, basicRibbon: 9000, basicRoundedRibbon: 10000, basicSquareRibbon: 11000, chalkRibbon: 12000, dryRibbon: 13000, featheredRibbon: 14000 }[kind];
  const rim = tiledNoise(64, 8, seed);
  const grain = tiledNoise(size, kind === "graphite" ? 10 : 18, seed + 1);
  const broad = tiledNoise(size, 7, seed + 2);
  const fine = tiledNoise(size, 48, seed + 3);
  const rimAt = (angle: number) => rim[Math.floor(((angle / (Math.PI * 2) + 1) % 1) * 63)]!;
  return (x, y) => {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
    const r = Math.hypot(u, v) * 2;
    const angle = Math.atan2(v, u);
    const at = y * size + x;
    if (kind === "felt") {
      // Fixed horizontal felt chisel: crisp rounded-rectangle profile with persistent parallel
      // fibre bands across u that sweep into subtle vertical streaks.
      const end = smooth(clamp01((0.5 - Math.abs(u)) * 14));
      const side = smooth(clamp01((0.5 - Math.abs(v)) * 7.5));
      const r4 = Math.pow(Math.pow(Math.abs(u * 2), 4) + Math.pow(Math.abs(v * 2), 4), 0.25);
      const corner = smooth(clamp01((1 - r4) * 8));
      const streak = 0.86 + 0.14 * bands(u + 0.5, seed);
      const micro = 0.94 + 0.06 * grain[at]!;
      return end * side * corner * streak * micro;
    }
    if (kind === "reed") {
      // Continuous flat reed calligraphy nib with crisp chisel ends and distinct parallel reed
      // grooves across u that vary slightly across variants.
      const end = smooth(clamp01((0.5 - Math.abs(u)) * 24));
      const side = smooth(clamp01((0.5 - Math.abs(v)) * 8));
      const phase = variant * 1.13;
      const fineBristle = 0.5 + 0.5 * Math.sin((u + 0.5) * Math.PI * 2 * 22 + phase);
      const midBristle = 0.5 + 0.5 * Math.sin((u + 0.5) * Math.PI * 2 * 9 - phase * 0.7);
      const bristle = 0.45 * fineBristle + 0.25 * midBristle + 0.30 * bands(u + 0.5, seed);
      const grooves = 0.42 + 0.58 * bristle;
      const micro = 0.85 + 0.15 * (grain[at]! * 0.55 + fine[at]! * 0.45);
      return end * side * grooves * micro;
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
      // Crumbly porous wax crayon stub: soft rounded-squircle profile and balanced high-frequency
      // chalky islands give diagonal stub ends without long horizontal barcode stripes.
      const wx = x + (grain[at]! - 0.5) * 3;
      const wy = y + (broad[at]! - 0.5) * 3;
      const crumb = sampleTile(grain, size, wx, wy) * 0.40 + sampleTile(fine, size, wx, wy) * 0.44 + hash01(seed + 7, at) * 0.16;
      const islands = smooth(clamp01((crumb - 0.25) / 0.46));
      const rStub = Math.pow(Math.pow(Math.abs(u * 2), 2.6) + Math.pow(Math.abs(v * 2), 2.6), 1 / 2.6);
      const edgeR = 0.94 + (broad[at]! - 0.5) * 0.08 + (grain[at]! - 0.5) * 0.14;
      const disc = smooth(clamp01((edgeR - rStub) / 0.11));
      const rimZone = smooth(clamp01((rStub - 0.64) / 0.28));
      const edgeBreak = 1 - 0.56 * rimZone * (1 - islands);
      return disc * edgeBreak * Math.pow(islands, 1.18);
    }
    if (kind === "washCore") {
      // Watercolour's secondary particle reinforces only the inner wet pool so `max` blending never
      // leaves a secondary ring near the feathery capillary rim.
      const wx = x + (broad[at]! - 0.5) * 4;
      const wy = y + (grain[at]! - 0.5) * 4;
      const mottle = sampleTile(broad, size, wx, wy) * 0.6 + sampleTile(grain, size, wx, wy) * 0.4;
      const coreBoundary = 0.68 + (mottle - 0.5) * 0.14;
      const coreEdge = smooth(clamp01((coreBoundary - r) / 0.28));
      const coreGuard = smooth(clamp01((0.86 - r) / 0.06));
      return coreEdge * coreGuard * (0.86 + 0.10 * mottle);
    }
    // Watercolour primary wash: an even wet core inside a ragged waterline. The rim is
    // broken by lobes and fine nicks, so overlapping dabs dissolve without circular stamp rings.
    const wx = x + (broad[at]! - 0.5) * 4.5 + (grain[at]! - 0.5) * 2.5;
    const wy = y + (grain[at]! - 0.5) * 4.5 - (broad[at]! - 0.5) * 2.5;
    const warpedBroad = sampleTile(broad, size, wx, wy);
    const warpedGrain = sampleTile(grain, size, wx, wy);
    const warpedFine = sampleTile(fine, size, wx, wy);
    const fringe = smooth(clamp01((r - 0.56) / 0.18));
    const speck = (hash01(seed + 19, at) - 0.5) * 0.14 * fringe;
    const capillary = clamp01(warpedFine * 0.3 + warpedGrain * 0.42 + warpedBroad * 0.28 + speck * 0.4);
    const innerBody = 0.93 + 0.04 * warpedGrain + 0.03 * warpedBroad;
    const boundary = 0.8 + (capillary - 0.5) * 0.44;
    const mainEdge = smooth(clamp01((boundary - r) / 0.2));
    const mistReach = 0.90 + (capillary - 0.5) * 0.16;
    const outerMist = smooth(clamp01((mistReach - r) / 0.20)) * smooth(clamp01((capillary - 0.36) / 0.38));
    const envelope = clamp01(mainEdge * 0.94 + outerMist * 0.08);
    const guard = smooth(clamp01((0.93 - r) / 0.04));
    return envelope * innerBody * guard;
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
    if (kind === "crayonMask") {
      const warpX = tiledNoise(PAPER, 18, 501);
      const warpY = tiledNoise(PAPER, 18, 502);
      const clouds = tiledNoise(PAPER, 24, 510);
      const bumps = tiledNoise(PAPER, 48, 511);
      const grain = tiledNoise(PAPER, 96, 512);
      const ridgeSrc = tiledNoise(PAPER, 128, 515);
      const fineTooth = tiledNoise(PAPER, 160, 513);
      return toCanvas(factory, PAPER, PAPER, (x, y) => {
        const at = y * PAPER + x;
        const dx = (warpX[at]! - 0.5) * 3.5;
        const dy = (warpY[at]! - 0.5) * 3.5;
        const ridge = 1 - Math.abs(2 * ridgeSrc[at]! - 1);
        const raw =
          sampleTile(clouds, PAPER, x + dx, y + dy) * 0.10 +
          sampleTile(bumps, PAPER, x + dx * 0.5, y + dy * 0.5) * 0.17 +
          sampleTile(grain, PAPER, x + dx * 0.25, y + dy * 0.25) * 0.22 +
          ridge * 0.18 +
          fineTooth[at]! * 0.15 +
          hash01(514, at) * 0.18;
        const pits = clamp01((raw - 0.24) / 0.48);
        const cotton = 0.5 * pits + 0.5 * smooth(pits);
        return (1 - level) + level * (0.02 + 0.98 * Math.pow(cotton, 1.85));
      });
    }
    const middle = tiledNoise(PAPER, 24, 611);
    const fine = tiledNoise(PAPER, 72, 612);
    return toCanvas(factory, PAPER, PAPER, (x, y) => {
      const at = y * PAPER + x;
      const u = x / PAPER, v = y / PAPER;
      const warpA = 0.5 + 0.5 * Math.cos((u * 32 + (middle[at]! - 0.5) * 1.4) * Math.PI * 2);
      const warpB = 0.5 + 0.5 * Math.cos((v * 28 + (fine[at]! - 0.5) * 1.1) * Math.PI * 2);
      const crossWeave = warpA * 0.55 + warpB * 0.45;
      const tooth = middle[at]! * 0.45 + fine[at]! * 0.35 + hash01(613, at) * 0.20;
      const linen = Math.min(1, Math.max(0.42, 0.55 + 0.25 * crossWeave + 0.20 * tooth));
      return (1 - level) + level * linen;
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
