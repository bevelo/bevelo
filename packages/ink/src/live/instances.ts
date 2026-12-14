import { outlineNib, type InkBrush } from "../pure/brushes";
import type { InkStampWalker } from "../pure/stamps";
import type { InkErasure, InkSample, InkStroke, Rect } from "../pure/types";
import type { InkCanvas } from "./surface";

/** Instance data for one draw: `count` instances of `stride` floats from the start of `data`. */
export interface InkInstances {
  readonly data: Float32Array;
  readonly count: number;
}

/** Floats per dab: x, y, half length, half width, rotation, alpha, variant. */
export const STAMP_STRIDE = 7;
/** Floats per swept segment: both ends, then both radii. */
export const SEGMENT_STRIDE = 6;

/** Packs dabs and segments into one reused array, the layout both GPU rasterisers draw from. */
export interface InkInstancePacker {
  /** The dabs `walker` lays up to sample `end`. */
  stamps(samples: readonly InkSample[], end: number, walker: InkStampWalker): InkInstances;
  /** The segments ending at samples [from, end), each from the sample before it. */
  segments(samples: readonly InkSample[], from: number, end: number): InkInstances;
  /** Every erasure path as round segments. */
  erasures(erasures: readonly InkErasure[]): InkInstances;
}

export function createInstancePacker(): InkInstancePacker {
  let scratch = new Float32Array(4096);
  const reserve = (floats: number): Float32Array => {
    if (scratch.length < floats) scratch = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
    return scratch;
  };
  const growPreserve = (floats: number, preserve: number) => {
    if (scratch.length < floats) {
      const next = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
      if (preserve > 0) next.set(scratch.subarray(0, preserve));
      scratch = next;
    }
    return scratch;
  };
  return {
    stamps(samples, end, walker) {
      let off = 0;
      let data = scratch;
      walker.walk(samples, end, (s) => {
        if (off + STAMP_STRIDE > data.length) data = growPreserve(off + STAMP_STRIDE, off);
        data[off] = s.x;
        data[off + 1] = s.y;
        data[off + 2] = s.length / 2;
        data[off + 3] = s.width / 2;
        data[off + 4] = s.rotation;
        data[off + 5] = s.alpha < 1 ? s.alpha : 1;
        data[off + 6] = s.variant;
        off += STAMP_STRIDE;
      });
      return { data, count: off / STAMP_STRIDE };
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
