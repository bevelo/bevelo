import { hash01 } from "../pure/random";
import { STAMP_VARIANTS } from "../pure/stamps";
import type { InkStampTexture } from "../pure/brushes";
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

/** The paper's height field, 0 in the valleys and 1 on the peaks. */
let paperHeight: Float32Array | undefined;

function paperField(): Float32Array {
  if (paperHeight !== undefined) return paperHeight;
  const broad = tiledNoise(PAPER, 6, 11);
  const middle = tiledNoise(PAPER, 24, 12);
  const fine = tiledNoise(PAPER, 96, 13);
  const field = new Float32Array(PAPER * PAPER);
  for (let index = 0; index < field.length; index += 1) {
    // Mostly fine tooth: a broad term strong enough to see reads as clouds, not as paper.
    const value = broad[index]! * 0.06 + middle[index]! * 0.24 + fine[index]! * 0.42 + hash01(14, index) * 0.28;
    field[index] = smooth(clamp01((value - 0.28) / 0.44));
  }
  paperHeight = field;
  return field;
}

/** Dab textures, one atlas per kind: `STAMP_VARIANTS` squares side by side. */
const DAB_SIZE: Readonly<Record<InkStampTexture, number>> = { graphite: 48, wax: 128, wash: 128 };

function dabAlpha(kind: InkStampTexture, variant: number, size: number): (x: number, y: number) => number {
  const seed = 100 + variant * 17 + (kind === "graphite" ? 0 : kind === "wax" ? 1000 : 2000);
  const rim = tiledNoise(64, 8, seed);
  const grain = tiledNoise(size, kind === "graphite" ? 12 : 20, seed + 1);
  const rows = kind === "wax" ? tiledNoise(size, 6, 1002) : grain;
  const rimAt = (angle: number) => rim[Math.floor(((angle / (Math.PI * 2) + 1) % 1) * 63)]!;
  return (x, y) => {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
    const r = Math.hypot(u, v) * 2;
    const angle = Math.atan2(v, u);
    const at = y * size + x;
    if (kind === "graphite") {
      // A loose clump of grains: most of the disc is empty, so many dabs build a broken line.
      const edge = clamp01((0.92 + (rimAt(angle) - 0.5) * 0.3 - r) * 6);
      const clump = clamp01((grain[at]! - 0.2) * 2);
      return edge * clump * (0.55 + hash01(seed, at, 3) * 0.45);
    }
    if (kind === "wax") {
      // Wax dragged along x, the dab's travel axis: each pixel row is one fine streak whose
      // strength drifts slowly along it, so dabs laid end to end draw continuous lines. The rim is
      // soft so the stroke's edge feathers instead of showing every dab.
      const edge = smooth(clamp01((0.92 + (rimAt(angle) - 0.5) * 0.16 - r) * 6));
      // The rows are the same in every variant, so overlapping dabs reinforce one set of streaks
      // instead of averaging four sets into an even grey.
      const line = hash01(1000, y, 9) * 0.65 + rows[y * size + (x % size)]! * 0.35;
      // Near-binary streaks: the gaps must stay almost clear in every dab, or a dozen overlapping
      // dabs fill them in and the stroke reads as flat.
      const streaks = smooth(clamp01((line - 0.36) / 0.2));
      const pits = grain[at]! < 0.18 ? grain[at]! / 0.18 : 1;
      return edge * (0.7 + streaks * 0.3) * pits;
    }
    // Watercolour: an even, soft-edged disc with a wavering boundary. Pigment builds up where dabs
    // overlap, so a slow turn or a stroke crossing itself comes out darker, as a wet wash does.
    const boundary = 0.9 + (rimAt(angle) - 0.5) * 0.06;
    const inside = smooth(clamp01((boundary - r) * 8));
    return inside * (0.8 + grain[at]! * 0.2);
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
export function paperTexture(factory: InkCanvasFactory, depth: number): InkCanvas {
  const quantized = Math.round(clamp01(depth) * 20) / 20;
  return cached(factory, `paper:${quantized}`, () => {
    const field = paperField();
    // Grain is pits, not a tint: most of the paper takes full ink and the low hollows take none, so
    // a heavily inked stroke stays dark with clear specks instead of turning evenly grey.
    return toCanvas(factory, PAPER, PAPER, (x, y) => 1 - quantized * smooth(clamp01((0.37 - field[y * PAPER + x]!) / 0.12)));
  });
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
