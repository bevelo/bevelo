// Native WebGPU, WebGL2, and Canvas 2D backends with atlas textures, clips, curves, retained buffers, and LOD.
// @experimental — may change in any minor release.

export type {
  CanvasAtlasRegion,
  CanvasBackendAttempt,
  CanvasBackendInfo,
  CanvasBackendKind,
  CanvasBackendOptions,
  CanvasBackendPreference,
  CanvasGpuAtlas,
  CanvasGpuBatch,
  CanvasGpuColor,
  CanvasGpuEncoder,
  CanvasRenderBackend,
  CanvasRenderFrame,
} from "./gpu/types";
export { parseGpuColor } from "./gpu/color";
export { createGpuAtlas } from "./gpu/atlas";
export { createGpuBatch } from "./gpu/batch";
export { probeCanvasBackend } from "./gpu/probe";
export { createCanvasBackend } from "./gpu/factory";
