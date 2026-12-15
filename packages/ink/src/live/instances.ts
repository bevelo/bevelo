import { outlineNib, type InkBrush } from "../pure/brushes";
import type { InkStampWalker } from "../pure/stamps";
import type { InkErasure, InkSample, InkStroke, Rect } from "../pure/types";
import type { InkCanvas } from "./surface";

/** Instance data for one draw: `count` instances of `stride` floats from the start of `data`. */
export interface InkInstances {
  readonly data: Float32Array;
  readonly count: number;
}

/** Floats per dab: x, y, half length, half width, rotation, alpha, variant, threshold, mask offset, texture range, texture aspect and endpoint mode. */
export const STAMP_STRIDE = 14;
/** Floats per swept segment: both ends, then both radii and both alphas. */
export const SEGMENT_STRIDE = 8;

/** Dab instances split by particle system so each can use its own texture and blend mode. */
export interface InkStampPasses extends InkInstances {
  readonly primary: InkInstances;
  readonly secondary?: InkInstances;
}

/** Packs dabs and segments into reused arrays, the layout both GPU rasterisers draw from. */
export interface InkInstancePacker {
  /** The dabs `walker` lays up to sample `end`. */
  stamps(samples: readonly InkSample[], end: number, walker: InkStampWalker, terminal?: boolean): InkStampPasses;
  /** The segments ending at samples [from, end), each from the sample before it. */
  segments(samples: readonly InkSample[], from: number, end: number): InkInstances;
  /** Every erasure path as round segments. */
  erasures(erasures: readonly InkErasure[]): InkInstances;
}

export function createInstancePacker(): InkInstancePacker {
  const scratch = [new Float32Array(4096), new Float32Array(4096)] as [Float32Array, Float32Array];
  const reserve = (floats: number, layer: 0 | 1 = 0): Float32Array => {
    if (scratch[layer].length < floats) scratch[layer] = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
    return scratch[layer];
  };
  const growPreserve = (floats: number, preserve: number, layer: 0 | 1): Float32Array => {
    if (scratch[layer].length < floats) {
      const next = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
      if (preserve > 0) next.set(scratch[layer].subarray(0, preserve));
      scratch[layer] = next;
    }
    return scratch[layer];
  };
  return {
    stamps(samples, end, walker, terminal = true) {
      const offsets: [number, number] = [0, 0];
      const data: [Float32Array, Float32Array] = [scratch[0], scratch[1]];
      const last: [{ offset: number; adjustable: boolean }, { offset: number; adjustable: boolean }] = [{ offset: -1, adjustable: false }, { offset: -1, adjustable: false }];
      walker.walk(samples, end, (s) => {
        const layer = s.layer;
        const off = offsets[layer];
        const target = growPreserve(off + STAMP_STRIDE, off, layer);
        data[layer] = target;
        target[off] = s.x;
        target[off + 1] = s.y;
        target[off + 2] = s.length / 2;
        target[off + 3] = s.width / 2;
        target[off + 4] = s.rotation;
        target[off + 5] = s.alpha < 1 ? s.alpha : 1;
        target[off + 6] = s.variant;
        target[off + 7] = s.threshold;
        target[off + 8] = s.maskX;
        target[off + 9] = s.maskY;
        target[off + 10] = s.uvStart;
        target[off + 11] = s.uvEnd;
        target[off + 12] = s.aspect;
        target[off + 13] = s.endpoint;
        last[layer] = { offset: off, adjustable: s.adjustEndCapAlpha };
        offsets[layer] = off + STAMP_STRIDE;
      }, terminal);
      if (terminal) {
        for (const layer of [0, 1] as const) {
          if (last[layer].adjustable && data[layer]![last[layer].offset + 13] === 0) data[layer]![last[layer].offset + 13] = 2;
        }
      }
      const packLayer = (layer: 0 | 1): InkInstances => ({ data: data[layer], count: offsets[layer] / STAMP_STRIDE });
      const primary = packLayer(0);
      return offsets[1] === 0 ? { ...primary, primary } : { ...primary, primary, secondary: packLayer(1) };
    },
    segments(samples, from, end) {
      const start = Math.max(0, from);
      const count = Math.max(0, end - start);
      const data = reserve(count * SEGMENT_STRIDE);
      let off = 0;
      for (let index = start; index < end; index += 1) {
        const b = samples[index]!;
        const a = index > 0 ? samples[index - 1]! : b;
        data[off] = a.x;
        data[off + 1] = a.y;
        data[off + 2] = b.x;
        data[off + 3] = b.y;
        data[off + 4] = a.width / 2;
        data[off + 5] = b.width / 2;
        data[off + 6] = a.alpha;
        data[off + 7] = b.alpha;
        off += SEGMENT_STRIDE;
      }
      return { data, count };
    },
    erasures(erasures) {
      let total = 0;
      for (const erasure of erasures) total += erasure.path.length;
      const data = reserve(total * SEGMENT_STRIDE);
      let off = 0;
      for (const erasure of erasures) {
        const r = erasure.width / 2;
        const path = erasure.path;
        for (let index = 0; index < path.length; index += 1) {
          const point = path[index]!;
          const previous = path[index > 0 ? index - 1 : 0]!;
          data[off] = previous.x;
          data[off + 1] = previous.y;
          data[off + 2] = point.x;
          data[off + 3] = point.y;
          data[off + 4] = r;
          data[off + 5] = r;
          data[off + 6] = 1;
          data[off + 7] = 1;
          off += SEGMENT_STRIDE;
        }
      }
      return { data, count: off / SEGMENT_STRIDE };
    },
  };
}

/** The nib's frame for the sweep shader: its rotation and its minor-to-major ratio. */
export function nibFrame(brush: InkBrush, stroke: Pick<InkStroke, "nibAngle">): { rotation: number; aspect: number } {
  const nib = outlineNib(brush);
  if (nib.kind !== "oval") return { rotation: 0, aspect: 1 };
  return { rotation: nib.angle === "user" ? stroke.nibAngle : nib.fixedAngle, aspect: Math.max(nib.aspect, 1e-3) };
}

/** The pixel size and scale of a raster of `area` at up to `scale`, its sides at most `maxSide`. */
export function fitRaster(area: Rect, scale: number, maxSide: number): { scale: number; width: number; height: number } {
  const fit = Math.min(scale, maxSide / Math.max(1, area.width), maxSide / Math.max(1, area.height));
  return { scale: fit, width: Math.max(1, Math.ceil(area.width * fit)), height: Math.max(1, Math.ceil(area.height * fit)) };
}

/** Grows a shared output canvas to hold `width` × `height`, in powers of two; it never shrinks. */
export function growOutput(canvas: InkCanvas, width: number, height: number): void {
  if (canvas.width >= width && canvas.height >= height) return;
  canvas.width = Math.max(canvas.width, 2 ** Math.ceil(Math.log2(width)));
  canvas.height = Math.max(canvas.height, 2 ** Math.ceil(Math.log2(height)));
}
