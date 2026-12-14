import type { InkBrush, InkStampLayer } from "../../pure/brushes";
import type { InkInstances } from "../instances";
import type { InkGpuRaster } from "./types";

/** Device-pixel raster viewport and its world-space origin. */
export interface InkRasterView {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

/** One stamped particle layer draw. */
export interface InkStampCommand {
  readonly view: InkRasterView;
  readonly instances: InkInstances;
  readonly layer: InkStampLayer;
  readonly mask: readonly [depth: number, scale: number, movement: number, enabled: number];
  /** True draws into this frame's provisional scratch coverage rather than settled coverage. */
  readonly provisional: boolean;
}

/** One distance-field sweep draw, either adding coverage or cutting it away. */
export interface InkSweepCommand {
  readonly view: InkRasterView;
  readonly instances: InkInstances;
  readonly rotation: number;
  readonly aspect: number;
  readonly operation: "cover" | "erase";
  /** True draws into this frame's provisional scratch coverage rather than settled coverage. */
  readonly provisional: boolean;
}

/** The final colour/paper pass for one coverage target. */
export interface InkFinishCommand {
  readonly view: InkRasterView;
  readonly capacityW: number;
  readonly capacityH: number;
  readonly source: "coverage" | "scratch";
  readonly brush: InkBrush;
  readonly color: string;
}

/**
 * The backend half of a coverage target. It executes raster instructions and owns only
 * API-specific resources; target state, brush planning and instance packing stay backend-neutral.
 */
export interface InkRasterExecutor {
  /** Prepares a cleared coverage target, returning false when the device is gone. */
  begin(view: InkRasterView, capacityW: number, capacityH: number): boolean;
  /** Copies settled coverage into this frame's provisional scratch coverage. */
  copyCoverage(view: InkRasterView): void;
  /** Executes one stamped particle layer. */
  stamp(command: InkStampCommand): void;
  /** Executes one nib or eraser sweep. */
  sweep(command: InkSweepCommand): void;
  /** Executes the finish pass and returns the output rectangle. */
  finish(command: InkFinishCommand): InkGpuRaster;
  /** Releases this target's backend resources. */
  dispose(): void;
}
