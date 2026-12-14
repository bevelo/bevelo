import type { CanvasElement } from "../types";
import type { CanvasGpuBatch, CanvasGpuEncoder, CanvasRenderFrame } from "./types";
import { createGpuBatch } from "./batch";
import { S } from "./internal";

export interface CanvasBatchPatch {
  readonly slot: number;
  readonly data: Float32Array;
}

/** Backend-neutral scene work for one frame: what to upload and how many instances to draw. */
export type CanvasScenePlan =
  | { readonly mode: "needsFull" }
  | {
      readonly mode: "retained" | "patch" | "full";
      readonly batch: CanvasGpuBatch;
      readonly totalCount: number;
      readonly drawn: number;
      readonly overlay: boolean;
      readonly patches?: readonly CanvasBatchPatch[];
    };

/**
 * The canvas scene render pipe. It owns element encoding, retained-scene identity, dirty-patch
 * validation and CPU batch state. Backends execute the resulting upload/draw plan and never need
 * to understand document elements or patching policy.
 */
export function createCanvasScenePipe<T extends CanvasElement>(enc: CanvasGpuEncoder<T>) {
  const batch = createGpuBatch();
  const patchBatch = createGpuBatch(4);
  const idToSlot = new Map<string, number>();
  let sceneCount = 0, sceneElementCount = 0;

  const full = (f: CanvasRenderFrame<T>): CanvasScenePlan => {
    batch.clear();
    idToSlot.clear();
    for (let i = 0; i < f.elements.length; i += 1) {
      const el = f.elements[i]!, start = batch.count;
      enc.encode(batch, el, f.camera);
      if (batch.count - start === 1) idToSlot.set(el.id, start);
    }
    sceneCount = batch.count;
    sceneElementCount = f.elements.length;
    const overlay = enc.encodeOverlay !== undefined;
    if (overlay) enc.encodeOverlay!(batch, f.camera);
    return { mode: "full", batch, totalCount: batch.count, drawn: f.elements.length, overlay };
  };

  const prepare = (f: CanvasRenderFrame<T>): CanvasScenePlan => {
    if (f.retained === true && enc.encodeOverlay === undefined) {
      return { mode: "retained", batch, totalCount: sceneCount, drawn: sceneElementCount, overlay: false };
    }
    if (f.dirtyIds !== undefined && !f.structureDirty && enc.encodeOverlay === undefined) {
      if (f.dirtyIds.size === 0) return { mode: "needsFull" };
      for (let i = 0; i < f.elements.length; i += 1) {
        if (!idToSlot.has(f.elements[i]!.id)) return { mode: "needsFull" };
      }
      const patches: CanvasBatchPatch[] = [];
      for (let i = 0; i < f.elements.length; i += 1) {
        const el = f.elements[i]!, slot = idToSlot.get(el.id)!;
        patchBatch.clear();
        enc.encode(patchBatch, el, f.camera);
        if (patchBatch.count !== 1) return { mode: "needsFull" };
        const base = slot * S;
        for (let k = 0; k < S; k += 1) batch.data[base + k] = patchBatch.data[k]!;
        patches.push({ slot, data: patchBatch.data.slice(0, S) });
      }
      return { mode: "patch", batch, totalCount: sceneCount, drawn: sceneElementCount, overlay: false, patches };
    }
    return full(f);
  };

  return { prepare };
}
