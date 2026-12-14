import type { Camera, Point, Rect, Size } from "../surface";
import type { CanvasElement } from "../types";

export type CanvasBackendKind = "webgpu" | "webgl2" | "2d";
export type CanvasBackendPreference = "auto" | CanvasBackendKind;

export interface CanvasBackendAttempt {
  readonly kind: CanvasBackendKind;
  readonly ok: boolean;
  readonly reason: string;
}

export interface CanvasBackendInfo {
  readonly kind: CanvasBackendKind;
  readonly adapter?: string | undefined;
  readonly isFallbackAdapter?: boolean | undefined;
  readonly tileBasedGpu?: boolean | undefined;
  readonly attempts: readonly CanvasBackendAttempt[];
}

export type CanvasGpuColor = readonly [number, number, number, number];

export interface CanvasAtlasRegion {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CanvasGpuAtlas {
  readonly source: HTMLCanvasElement;
  readonly size: number;
  readonly version: number;
  packImage(key: string, image: CanvasImageSource, width: number, height: number): CanvasAtlasRegion | undefined;
  packText(
    key: string,
    draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
    width: number,
    height: number,
    dpr?: number,
  ): CanvasAtlasRegion | undefined;
  get(key: string): CanvasAtlasRegion | undefined;
  delete(key: string): void;
  clear(): void;
}

export interface CanvasGpuBatch {
  readonly count: number;
  readonly stride: number;
  readonly data: Float32Array;
  clear(): void;
  clip(rect: Rect): void;
  unclip(): void;
  rect(x: number, y: number, width: number, height: number, fill: string | CanvasGpuColor, stroke?: string | CanvasGpuColor, strokeWidth?: number, radius?: number, rotation?: number): void;
  ellipse(x: number, y: number, width: number, height: number, fill: string | CanvasGpuColor, stroke?: string | CanvasGpuColor, strokeWidth?: number, rotation?: number): void;
  line(x1: number, y1: number, x2: number, y2: number, color: string | CanvasGpuColor, width: number): void;
  image(x: number, y: number, width: number, height: number, uv: CanvasAtlasRegion, tint?: string | CanvasGpuColor, radius?: number, rotation?: number): void;
  polyline(points: readonly Point[], color: string | CanvasGpuColor, width: number, closed?: boolean): void;
  bezier(p0: Point, p1: Point, p2: Point, p3: Point, color: string | CanvasGpuColor, width: number, segments?: number): void;
}

export interface CanvasGpuEncoder<T extends CanvasElement = CanvasElement> {
  readonly atlas?: CanvasGpuAtlas | undefined;
  encode(batch: CanvasGpuBatch, element: T, camera: Camera): void;
  encodeOverlay?(batch: CanvasGpuBatch, camera: Camera): void;
  readonly clearColor?: CanvasGpuColor | undefined;
}

export interface CanvasBackendOptions {
  readonly preferred?: CanvasBackendPreference | readonly CanvasBackendKind[] | undefined;
  readonly powerPreference?: "high-performance" | "low-power" | undefined;
  readonly allowSoftwareAdapter?: boolean | undefined;
  readonly failIfMajorPerformanceCaveat?: boolean | undefined;
  readonly preserveDrawingBuffer?: boolean | undefined;
  readonly minBufferSize?: number | undefined;
  readonly onLost?: ((event: { readonly kind: CanvasBackendKind; readonly reason: string }) => void) | undefined;
  readonly onRestored?: ((event: { readonly kind: CanvasBackendKind }) => void) | undefined;
}

export interface CanvasRenderFrame<T extends CanvasElement = CanvasElement> {
  readonly elements: readonly T[];
  readonly camera: Camera;
  readonly viewport: Size;
  readonly ratio: { readonly x: number; readonly y: number };
  readonly dirtyRects: readonly Rect[];
  readonly whole: boolean;
  readonly retained?: boolean | undefined;
  readonly dirtyIds?: ReadonlySet<string> | undefined;
  readonly structureDirty?: boolean | undefined;
}

export interface CanvasRenderBackend<T extends CanvasElement = CanvasElement> {
  readonly info: CanvasBackendInfo;
  readonly lost: boolean;
  readonly supportsRetained?: boolean | undefined;
  render(frame: CanvasRenderFrame<T>): { readonly drawn: number; readonly overlay: boolean; readonly needsFull?: boolean | undefined };
  destroy(): void;
}
