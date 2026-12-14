import type { CanvasElement } from "../types";
import type { CanvasScenePlan } from "./scene";
import type { CanvasBackendInfo, CanvasGpuAtlas, CanvasGpuColor, CanvasRenderFrame } from "./types";

/** Texture and clear resources shared by backend executors. */
export interface CanvasDeviceResources {
  readonly atlas?: CanvasGpuAtlas | undefined;
  readonly clearColor?: CanvasGpuColor | undefined;
}

/**
 * One backend execution device. Unlike the public backend facade, it knows nothing about document
 * elements or retained-scene policy: it executes the scene pipe's upload/draw plan for a frame.
 */
export interface CanvasBackendDevice<T extends CanvasElement = CanvasElement> {
  readonly info: CanvasBackendInfo;
  readonly lost: boolean;
  readonly supportsRetained?: boolean | undefined;
  execute(plan: Exclude<CanvasScenePlan, { readonly mode: "needsFull" }>, frame: CanvasRenderFrame<T>): { readonly drawn: number; readonly overlay: boolean };
  destroy(): void;
}
