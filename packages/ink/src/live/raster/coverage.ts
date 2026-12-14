import type { Rect } from "../../pure/types";
import { fitRaster } from "../instances";

export interface CoverageView {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Ownership for the target-level raster state every backend shares: world-to-pixel fitting,
 * power-of-two coverage capacity, and whether the visible coverage is settled or provisional.
 * Backends own only the API-specific textures those dimensions allocate.
 */
export function createCoverageState(maxSide: number): {
  readonly view: CoverageView;
  readonly capacityW: number;
  readonly capacityH: number;
  readonly sketching: boolean;
  begin(area: Rect, scale: number): { readonly scale: number; readonly width: number; readonly height: number };
  startProvisional(): boolean;
  finishSource(): "coverage" | "scratch";
} {
  let sketching = false;
  let capacityW = 0, capacityH = 0;
  let view: CoverageView = { x: 0, y: 0, scale: 1, width: 1, height: 1 };
  return {
    get view() { return view; },
    get capacityW() { return capacityW; },
    get capacityH() { return capacityH; },
    get sketching() { return sketching; },
    begin(area, scale) {
      const fitted = fitRaster(area, scale, maxSide);
      capacityW = Math.max(capacityW, 2 ** Math.ceil(Math.log2(fitted.width)));
      capacityH = Math.max(capacityH, 2 ** Math.ceil(Math.log2(fitted.height)));
      view = { x: area.x, y: area.y, scale: fitted.scale, width: fitted.width, height: fitted.height };
      sketching = false;
      return fitted;
    },
    startProvisional() {
      if (sketching) return false;
      sketching = true;
      return true;
    },
    finishSource() {
      const source = sketching ? "scratch" : "coverage";
      sketching = false;
      return source;
    },
  };
}
