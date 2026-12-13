import { hash01 } from "../pure/random";
import { STAMP_VARIANTS } from "../pure/stamps";
import type { InkGrain, InkStampTexture } from "../pure/brushes";
import { context2d, type InkCanvas, type InkCanvasFactory } from "./surface";

// Procedural textures: the paper's tooth and the dabs the stamped brushes lay. They are generated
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

/** Dab textures, one atlas per kind: `STAMP_VARIANTS` squares side by side. */
const DAB_SIZE: Readonly<Record<InkStampTexture, number>> = { graphite: 48, wax: 128, wash: 128, felt: 64, reed: 128 };

function dabAlpha(kind: InkStampTexture, variant: number, size: number): (x: number, y: number) => number {
  const seed = 100 + variant * 17 + { graphite: 0, wax: 1000, wash: 2000, felt: 3000, reed: 4000 }[kind];
  const rim = tiledNoise(64, 8, seed);
  const grain = tiledNoise(size, kind === "graphite" ? 12 : 20, seed + 1);
  const rows = kind === "wax" ? tiledNoise(size, 6, seed + 2) : grain;
  const rimAt = (angle: number) => rim[Math.floor(((angle / (Math.PI * 2) + 1) % 1) * 63)]!;
  return (x, y) => {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
    const r = Math.hypot(u, v) * 2;
    const angle = Math.atan2(v, u);
    const at = y * size + x;
    if (kind === "felt" || kind === "reed") {
      // A held nib: x runs along its edge, y across its thickness. Each column is one fibre of the
      // tip, mostly shared by every variant, so the dabs laid as it moves draw faint lines along
      // the stroke; the ends are soft so the stroke's outline stays smooth.
      const line = hash01(kind === "felt" ? 3000 : 4000, x, 9) * 0.65 + grain[at]! * 0.35;
      const across = Math.abs(v) * 2;
      if (kind === "felt") {
        const ends = smooth(clamp01((0.5 - Math.abs(u)) * 12));
        return ends * smooth(clamp01((1 - across) * 4)) * (0.72 + line * 0.28);
      }
      // A cut reed: a crisp edge, and a few broad bands along its width that hold less ink, so the
      // ribbon shows soft lighter stripes. The bands are smooth: per-pixel noise here turns into
      // dotted lines once dabs are laid side by side.
      const ends = smooth(clamp01((0.5 - Math.abs(u)) * 24));
      const band = bands(x / size, kind === "reed" ? 4000 + variant * 0.15 : 0);
      const fibre = hash01(4000, x, 9);
      return ends * smooth(clamp01((1 - across) * 3)) * (0.42 + 0.43 * smooth(clamp01((band - 0.25) / 0.4)) + 0.15 * fibre);
    }
    if (kind === "graphite") {
      // A loose clump of grains: most of the disc is empty, so many dabs build a broken line.
      const edge = clamp01((0.92 + (rimAt(angle) - 0.5) * 0.3 - r) * 6);
      const clump = clamp01((grain[at]! - 0.2) * 2);
      return edge * clump * (0.55 + hash01(seed, at, 3) * 0.45);
    }
    if (kind === "wax") {
      // A crayon tip pressed flat: a soft disc with a ragged rim, its deposit mottled in blotches of
      // a few sizes. It has no direction, so laid at random angles the stroke builds an even,
      // blotchy body, lighter towards its edge where fewer dabs reach.
      const nick = (hash01(seed, Math.floor((angle + Math.PI) * 14), 7) - 0.5) * 0.12;
      const edge = smooth(clamp01((0.88 + (rimAt(angle) - 0.5) * 0.2 + nick - r) * 12));
      const blotch = smooth(clamp01((grain[at]! * 0.7 + rows[at]! * 0.3 - 0.25) / 0.5));
      return edge * (0.35 + 0.65 * blotch);
    }
    // Watercolour: an even, soft-edged disc with a wavering boundary. Pigment builds up where dabs
    // overlap, so a slow turn or a stroke crossing itself comes out darker, as a wet wash does.
    const boundary = 0.9 + (rimAt(angle) - 0.5) * 0.06;
    const inside = smooth(clamp01((boundary - r) * 4.5));
    return inside * (0.75 + grain[at]! * 0.25) * (0.85 + hash01(seed, at, 6) * 0.15);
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

/** The atlas for a dab texture, and the side of one variant in it. */
export function dabAtlas(factory: InkCanvasFactory, kind: InkStampTexture): { readonly canvas: InkCanvas; readonly size: number } {
  const size = DAB_SIZE[kind];
  const canvas = cached(factory, `dab:${kind}`, () => {
    const variants = Array.from({ length: STAMP_VARIANTS }, (_, variant) => dabAlpha(kind, variant, size));
    return toCanvas(factory, size * STAMP_VARIANTS, size, (x, y) => variants[Math.floor(x / size)]!(x % size, y));
  });
  return { canvas, size };
}

/** World units one paper texel covers is a brush setting; this is the texel count of the tile. */
export const PAPER_TEXELS = PAPER;
