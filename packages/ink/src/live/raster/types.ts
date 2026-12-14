import type { InkStampWalker } from "../../pure/stamps";
import type { InkErasure, InkSample, InkStroke, Rect } from "../../pure/types";
import type { InkCanvas, InkCanvasFactory } from "../surface";

/** Where a finished raster sits in the rasteriser's canvas, for `drawImage`'s source rectangle. */
export interface InkGpuRaster {
  readonly canvas: InkCanvas;
  readonly sx: number;
  readonly sy: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One coverage buffer on the GPU. A renderer rasterises through one target, and each live stroke
 * keeps its own between frames, so the two never paint over each other's coverage.
 */
export interface InkGpuTarget {
  /**
   * Starts a raster of `area` (world units) at up to `scale` pixels per unit, clearing the coverage.
   * Returns the scale used, lower when the area would exceed the largest side, or 0 when the
   * context is gone.
   */
  begin(area: Rect, scale: number): number;
  /**
   * Adds coverage for samples [from, to) of `stroke`; a stamped brush takes its dabs from `walker`.
   * Provisional coverage lasts until the next `finish` only, for a live stroke's unsettled end;
   * add it after the frame's lasting coverage.
   */
  cover(stroke: Pick<InkStroke, "brush" | "nibAngle" | "size">, samples: readonly InkSample[], from: number, to: number, walker: InkStampWalker | undefined, provisional?: boolean, terminal?: boolean): void;
  /** Cuts erasures out of the coverage. */
  erase(erasures: readonly InkErasure[]): void;
  /**
   * Colours the coverage through the paper into the context's output canvas. Draw from the returned
   * rectangle before any other target finishes: they share that canvas.
   */
  finish(stroke: Pick<InkStroke, "brush" | "color">): InkGpuRaster;
  /** Releases the coverage buffer. */
  dispose(): void;
}

/**
 * A GPU ink rasteriser: one WebGPU device or WebGL2 context with its shaders and textures, shared
 * by every target made from it. Browsers cap live contexts at a handful, so a page makes one and
 * shares it.
 */
export interface InkGpu {
  /** Which API paints. */
  readonly backend: "webgpu" | "webgl2";
  /** False once the context is lost; callers then paint with Canvas2D. */
  readonly available: boolean;
  /** A new coverage buffer, or undefined when the context is gone. */
  createTarget(): InkGpuTarget | undefined;
  /** Releases the context's resources. */
  dispose(): void;
}

/** Options for a GPU rasteriser. */
export interface InkGpuOptions {
  /** Makes the GPU canvas and the texture sources. */
  readonly createCanvas?: InkCanvasFactory;
  /** The largest raster side, in pixels. */
  readonly maxSide?: number;
}
