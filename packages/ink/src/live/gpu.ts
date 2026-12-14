import { defaultCanvasFactory, type InkCanvasFactory } from "./surface";
import { createWebGl2Backend } from "./backends/webgl2";
import type { InkGpu, InkGpuOptions } from "./raster/types";

export type { InkGpu, InkGpuOptions, InkGpuRaster, InkGpuTarget } from "./raster/types";

/** A WebGL2 rasteriser, or undefined where WebGL2 or its shaders are unavailable. */
export function createInkGpu(options: InkGpuOptions = {}): InkGpu | undefined {
  return createWebGl2Backend(options);
}

const shared = new WeakMap<InkCanvasFactory, InkGpu | null>();

/**
 * The one GPU rasteriser for a canvas factory, made on first use; undefined without WebGL2. Every
 * renderer and live stroke on a page shares it instead of opening a context each.
 */
export function sharedInkGpu(factory: InkCanvasFactory = defaultCanvasFactory): InkGpu | undefined {
  let gpu = shared.get(factory);
  if (gpu === undefined || (gpu !== null && !gpu.available)) {
    gpu = createInkGpu({ createCanvas: factory }) ?? null;
    shared.set(factory, gpu);
  }
  return gpu ?? undefined;
}
