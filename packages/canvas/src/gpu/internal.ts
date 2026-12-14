import type { CanvasElement } from "../types";
import type { CanvasBackendKind, CanvasBackendOptions, CanvasGpuColor, CanvasRenderFrame } from "./types";

export type GpuBuf = { readonly size: number; destroy(): void };
export type GpuTex = { createView(): unknown; destroy(): void };
export type GpuPassOps = { setPipeline(p: unknown): void; setBindGroup(i: number, g: unknown): void; setVertexBuffer(s: number, b: GpuBuf): void; draw(vc: number, ic?: number, fv?: number, fi?: number): void };
export type GpuDev = {
  readonly queue: {
    writeBuffer(b: GpuBuf, o: number, d: ArrayBufferLike, doff?: number, sz?: number): void;
    copyExternalImageToTexture?(src: unknown, dst: unknown, size: readonly [number, number]): void;
    submit(c: readonly unknown[]): void;
  };
  readonly lost?: Promise<{ readonly reason?: string; readonly message?: string }>;
  createShaderModule(d: unknown): unknown;
  createBuffer(d: unknown): GpuBuf;
  createTexture?(d: unknown): GpuTex;
  createSampler?(d: unknown): unknown;
  createRenderPipeline(d: unknown): { getBindGroupLayout(i: number): unknown };
  createBindGroup(d: unknown): unknown;
  createRenderBundleEncoder?(d: { readonly colorFormats: readonly string[] }): GpuPassOps & { finish(): unknown };
  createCommandEncoder(): {
    beginRenderPass(d: unknown): GpuPassOps & { executeBundles?(bundles: readonly unknown[]): void; end(): void };
    finish(): unknown;
  };
  destroy(): void;
};
export type GpuAdp = {
  readonly isFallbackAdapter?: boolean;
  readonly info?: { readonly vendor?: string; readonly architecture?: string; readonly device?: string; readonly description?: string; readonly isFallbackAdapter?: boolean };
  readonly limits?: { readonly maxBufferSize?: number };
  requestDevice(d?: unknown): Promise<GpuDev>;
};
export type GpuCtx = { configure(d: unknown): void; getCurrentTexture(): { createView(): unknown } };
export type GpuProbeOk = { readonly ok: true; readonly device: GpuDev; readonly adapter?: string | undefined; readonly isFallback: boolean; readonly tileBased: boolean; readonly format: string };

export const S = 16, IB = S * 4;
export const ZERO: CanvasGpuColor = [0, 0, 0, 0];
export const WHITE_PACKED = 0xffffffff;
export const SW_RE = /(swiftshader|llvmpipe|lavapipe|basic render)/i;
export const TILE_VENDORS = /* @__PURE__ */ new Set(["apple", "arm", "qualcomm", "img-tec"]);
export const DEFAULT_ORDER: readonly CanvasBackendKind[] = ["webgpu", "webgl2", "2d"];

export function orderFor(pref: CanvasBackendOptions["preferred"]): readonly CanvasBackendKind[] {
  return typeof pref === "string" ? (pref === "auto" ? DEFAULT_ORDER : [pref]) : (pref ?? DEFAULT_ORDER);
}

export function setUniforms<T extends CanvasElement>(u: Float32Array, f: CanvasRenderFrame<T>): void {
  const s = f.camera.scale > 0 && Number.isFinite(f.camera.scale) ? f.camera.scale : 1;
  const sDpr = Math.max(s * Math.max(f.ratio.x, f.ratio.y, 1), 1e-4);
  u[0] = s; u[1] = f.camera.offset.x; u[2] = f.camera.offset.y;
  u[4] = Math.max(f.viewport.width, 1); u[5] = Math.max(f.viewport.height, 1);
  u[6] = 1 / sDpr; u[7] = sDpr;
}

export function rgbaUnpack(u: Uint32Array, idx: number): string {
  const p = u[idx]!;
  return `rgba(${p & 255},${(p >>> 8) & 255},${(p >>> 16) & 255},${((p >>> 24) & 255) / 255})`;
}
