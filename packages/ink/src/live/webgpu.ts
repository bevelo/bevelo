import { sharedInkGpu } from "./gpu";
import { createWebGpuBackend } from "./backends/webgpu";
import { defaultCanvasFactory, type InkCanvasFactory } from "./surface";
import type { InkGpu, InkGpuOptions } from "./raster/types";

/** A WebGPU rasteriser, or undefined where WebGPU, an adapter or the canvas context is unavailable. */
export function createInkWebGpu(options: InkGpuOptions = {}): Promise<InkGpu | undefined> {
  return createWebGpuBackend(options);
}

const shared = new WeakMap<InkCanvasFactory, Promise<InkGpu | undefined>>();

/**
 * The best GPU rasteriser for a canvas factory: WebGPU where the browser has it, else WebGL2, else
 * undefined, in which case renderers paint with Canvas2D. Made once per factory and shared.
 */
export function requestInkGpu(factory: InkCanvasFactory = defaultCanvasFactory): Promise<InkGpu | undefined> {
  let pending = shared.get(factory);
  if (pending === undefined) {
    pending = createInkWebGpu({ createCanvas: factory }).then((gpu) => gpu ?? sharedInkGpu(factory));
    shared.set(factory, pending);
  }
  const current = pending;
  return current.then((gpu) => {
    if (gpu === undefined || gpu.available) return gpu;
    const latest = shared.get(factory);
    if (latest !== current && latest !== undefined) return latest;
    gpu.dispose();
    const fresh = createInkWebGpu({ createCanvas: factory }).then((made) => made ?? sharedInkGpu(factory));
    shared.set(factory, fresh);
    return fresh;
  });
}
