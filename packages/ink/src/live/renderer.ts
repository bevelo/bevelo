import { strokeBounds } from "../pure/geometry";
import type { InkFill, InkStroke, Rect } from "../pure/types";
import { sharedInkGpu, type InkGpu, type InkGpuTarget } from "./gpu";
import { blendOf, finishLayer, paintCoverage, prepareCoverage, walkerFor, type InkLayer } from "./paint";
import { context2d, defaultCanvasFactory, type InkCanvas, type InkCanvasFactory, type InkContext } from "./surface";

/** Limits and hooks for a renderer. */
export interface InkRendererOptions {
  /** The most bytes of cached rasters kept. Least recently drawn strokes go first. */
  readonly maxBytes?: number;
  /**
   * The most strokes re-rasterised in one `draw` because the zoom moved to another level. The rest
   * are drawn from their old raster, scaled, and `draw` reports that another frame will sharpen them.
   */
  readonly rasterBudget?: number;
  /** The longest side of one cached raster, in pixels; a stroke larger at this zoom is cached coarser. */
  readonly maxRasterSide?: number;
  readonly createCanvas?: InkCanvasFactory;
  /** The GPU rasteriser to paint with, `false` for Canvas2D only, or absent for the shared one. */
  readonly gpu?: InkGpu | false;
}

/** Paints strokes and fills, keeping each stroke's pixels until the stroke object changes. */
export interface InkRenderer {
  /**
   * Draws `strokes` in order. `ctx`'s transform must map world units to device pixels; `view`, in
   * world units, skips strokes outside it. Returns true when some stroke was drawn from a raster
   * made at another zoom: call again on the next frame to sharpen it.
   */
  draw(ctx: InkContext, strokes: readonly InkStroke[], view?: Rect): boolean;
  /** Draws paint-bucket fills, which are vector and never cached. */
  drawFills(ctx: InkContext, fills: readonly InkFill[], view?: Rect): void;
  /** Drops the cached raster of every stroke not in `keep`: call after strokes are deleted. */
  retain(keep: Iterable<InkStroke>): void;
  /** Drops every cached raster. */
  clear(): void;
  /** Drops every cached raster and frees any shared GPU target. */
  dispose(): void;
  /** Bytes of rasters now cached. */
  readonly bytes: number;
  /** Whether rasters are being painted on the GPU. */
  readonly gpu: boolean;
  /** What paints rasters now: WebGPU, WebGL2, or Canvas2D when no GPU is in use. */
  readonly backend: "webgpu" | "webgl2" | "canvas2d";
}

interface Entry {
  readonly canvas: InkCanvas;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly level: number;
  readonly bytes: number;
  used: number;
}

/** Zoom quantised to half octaves: a raster is reused until the zoom moves about 41% away from it. */
function levelOf(scale: number): number {
  const clamped = Math.min(32, Math.max(1 / 16, scale));
  return 2 ** (Math.round(Math.log2(clamped) * 2) / 2);
}

function deviceScale(ctx: InkContext): number {
  const m = ctx.getTransform();
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
}

/** Room around a stroke's box for texture that strays past the nib and for antialiasing. */
const PAD = 2;

/** A renderer with a raster cache bounded by `maxBytes`. */
export function createInkRenderer(options: InkRendererOptions = {}): InkRenderer {
  const factory = options.createCanvas ?? defaultCanvasFactory;
  const maxBytes = Math.max(0, options.maxBytes ?? 128 * 1024 * 1024);
  const budget = Math.max(1, options.rasterBudget ?? 16);
  const maxSide = Math.max(64, options.maxRasterSide ?? 4096);
  const cache = new Map<InkStroke, Entry>();
  const boundsCache = new WeakMap<InkStroke, { readonly len: number; readonly box: Rect }>();
  const boundsOf = (stroke: InkStroke): Rect => {
    const len = stroke.samples.length;
    const cached = boundsCache.get(stroke);
    if (cached !== undefined && cached.len === len) return cached.box;
    const box = strokeBounds(stroke);
    boundsCache.set(stroke, { len, box });
    return box;
  };
  let bytes = 0;
  let frame = 0;
  let target: InkGpuTarget | undefined;
  const gpuNow = (): InkGpuTarget | undefined => {
    if (options.gpu === false) return undefined;
    const gpu = options.gpu ?? sharedInkGpu(factory);
    if (gpu === undefined || !gpu.available) return (target = undefined);
    target ??= gpu.createTarget();
    return target;
  };

  const raster = (stroke: InkStroke, level: number): Entry => {
    const box = boundsOf(stroke);
    const area = { x: box.x - PAD, y: box.y - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 };
    const scale = Math.min(level, maxSide / Math.max(1, area.width), maxSide / Math.max(1, area.height));
    const width = Math.max(1, Math.ceil(area.width * scale));
    const height = Math.max(1, Math.ceil(area.height * scale));
    const device = gpuNow();
    if (device !== undefined && device.begin(area, scale) > 0) {
      device.cover(stroke, stroke.samples, 0, stroke.samples.length, walkerFor(stroke));
      if (stroke.erasures !== undefined) device.erase(stroke.erasures);
      const source = device.finish(stroke);
      const canvas = factory(source.width, source.height);
      // A GPU-to-GPU copy into a plain canvas: the cached raster outlives the shared coverage target.
      context2d(canvas).drawImage(source.canvas, source.sx, source.sy, source.width, source.height, 0, 0, source.width, source.height);
      return { canvas, x: area.x, y: area.y, scale, level, bytes: source.width * source.height * 4, used: frame };
    }
    const canvas = factory(width, height);
    const layer: InkLayer = { ctx: context2d(canvas), x: area.x, y: area.y, scale, width, height };
    prepareCoverage(layer);
    paintCoverage(layer, factory, stroke, stroke.samples, 0, stroke.samples.length, walkerFor(stroke));
    finishLayer(layer, factory, stroke, area);
    return { canvas, x: area.x, y: area.y, scale, level, bytes: width * height * 4, used: frame };
  };

  const store = (stroke: InkStroke, entry: Entry): void => {
    const old = cache.get(stroke);
    if (old !== undefined) { bytes -= old.bytes; cache.delete(stroke); }
    cache.set(stroke, entry);
    bytes += entry.bytes;
    for (const [key, candidate] of cache) {
      if (bytes <= maxBytes) break;
      // What this frame drew stays: evicting it would only make the next frame rasterise it again.
      if (candidate.used === frame) continue;
      cache.delete(key);
      bytes -= candidate.bytes;
    }
  };

  const visible = (stroke: InkStroke, view: Rect | undefined): boolean => {
    if (view === undefined) return true;
    const box = boundsOf(stroke);
    return box.x <= view.x + view.width && view.x <= box.x + box.width && box.y <= view.y + view.height && view.y <= box.y + box.height;
  };

  return {
    get bytes() { return bytes; },
    get gpu() { return gpuNow() !== undefined; },
    get backend() {
      if (gpuNow() === undefined) return "canvas2d";
      return options.gpu === undefined ? (sharedInkGpu(factory)?.backend ?? "canvas2d") : options.gpu === false ? "canvas2d" : options.gpu.backend;
    },
    draw(ctx, strokes, view) {
      frame += 1;
      const level = levelOf(deviceScale(ctx));
      let left = budget;
      let stale = false;
      for (const stroke of strokes) {
        if (stroke.samples.length === 0 || !visible(stroke, view)) continue;
        let entry = cache.get(stroke);
        if (entry === undefined || (entry.level !== level && left > 0)) {
          if (entry !== undefined) left -= 1;
          entry = raster(stroke, level);
          store(stroke, entry);
        } else {
          if (entry.level !== level) stale = true;
          cache.delete(stroke);
          cache.set(stroke, entry);
        }
        entry.used = frame;
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, stroke.opacity));
        ctx.globalCompositeOperation = blendOf(stroke);
        ctx.drawImage(entry.canvas, entry.x, entry.y, entry.canvas.width / entry.scale, entry.canvas.height / entry.scale);
        ctx.restore();
      }
      return stale;
    },
    drawFills(ctx, fills, view) {
      for (const fill of fills) {
        const box = fill.bounds;
        if (view !== undefined && !(box.x <= view.x + view.width && view.x <= box.x + box.width && box.y <= view.y + view.height && view.y <= box.y + box.height)) continue;
        let path = fillPaths.get(fill);
        if (path === undefined) {
          path = new Path2D();
          for (const ring of fill.rings) {
            const first = ring[0];
            if (first === undefined) continue;
            path.moveTo(first.x, first.y);
            for (let index = 1; index < ring.length; index += 1) path.lineTo(ring[index]!.x, ring[index]!.y);
            path.closePath();
          }
          fillPaths.set(fill, path);
        }
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, fill.opacity));
        ctx.fillStyle = fill.color;
        ctx.fill(path, "evenodd");
        ctx.restore();
      }
    },
    retain(keep) {
      const live = new Set(keep);
      for (const [stroke, entry] of cache) {
        if (live.has(stroke)) continue;
        cache.delete(stroke);
        bytes -= entry.bytes;
      }
    },
    clear() {
      cache.clear();
      bytes = 0;
    },
    dispose() {
      target?.dispose();
      target = undefined;
      cache.clear();
      bytes = 0;
    },
  };
}

const fillPaths = new WeakMap<InkFill, Path2D>();
