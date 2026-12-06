// Native WebGPU, WebGL2, and Canvas 2D backends with atlas textures, clips, curves, retained buffers, and LOD.
// @experimental — may change in any minor release.

import type { Camera, Point, Rect, Size } from "./surface";
import type { CanvasElement } from "./types";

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

type GpuBuf = { readonly size: number; destroy(): void };
type GpuTex = { createView(): unknown; destroy(): void };
type GpuPassOps = { setPipeline(p: unknown): void; setBindGroup(i: number, g: unknown): void; setVertexBuffer(s: number, b: GpuBuf): void; draw(vc: number, ic?: number, fv?: number, fi?: number): void };
type GpuDev = {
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
type GpuAdp = {
  readonly isFallbackAdapter?: boolean;
  readonly info?: { readonly vendor?: string; readonly architecture?: string; readonly device?: string; readonly description?: string; readonly isFallbackAdapter?: boolean };
  readonly limits?: { readonly maxBufferSize?: number };
  requestDevice(d?: unknown): Promise<GpuDev>;
};
type GpuCtx = { configure(d: unknown): void; getCurrentTexture(): { createView(): unknown } };
type GpuProbeOk = { readonly ok: true; readonly device: GpuDev; readonly adapter?: string | undefined; readonly isFallback: boolean; readonly tileBased: boolean; readonly format: string };

const S = 16, IB = S * 4;
const ZERO: CanvasGpuColor = [0, 0, 0, 0];
const WHITE_PACKED = 0xffffffff;
const SW_RE = /(swiftshader|llvmpipe|lavapipe|basic render)/i;
const TILE_VENDORS = new Set(["apple", "arm", "qualcomm", "img-tec"]);
const DEFAULT_ORDER: readonly CanvasBackendKind[] = ["webgpu", "webgl2", "2d"];
const colors = new Map<string, CanvasGpuColor>();
const packedColors = new Map<string, number>();

/** Parses CSS hex/rgb/rgba colors or `[r, g, b, a]` tuples into normalized `[0..1]` RGBA tuples. */
export function parseGpuColor(c: string | CanvasGpuColor, alpha?: number): CanvasGpuColor {
  let b: CanvasGpuColor | undefined;
  if (typeof c !== "string") b = c;
  else if ((b = colors.get(c)) === undefined) {
    const s = c.trim();
    if (s[0] === "#") {
      const h = s.slice(1), n = h.length;
      if (n === 3 || n === 4) {
        b = [parseInt(h[0]!, 16) / 15, parseInt(h[1]!, 16) / 15, parseInt(h[2]!, 16) / 15, n === 4 ? parseInt(h[3]!, 16) / 15 : 1];
      } else if (n === 6 || n === 8) {
        const p = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
        b = [p(0), p(2), p(4), n === 8 ? p(6) : 1];
      }
    } else if (s === "transparent" || s === "none") b = ZERO;
    else {
      const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(s);
      if (m) b = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, m[4] === undefined ? 1 : Number(m[4])];
    }
    b ??= [0, 0, 0, 1];
    if (colors.size >= 512) colors.clear();
    colors.set(c, b);
  }
  return alpha === undefined ? b : [b[0], b[1], b[2], Math.min(1, Math.max(0, b[3] * alpha))];
}

let lastColorStr = "", lastColorPacked = 0;

function packColor(c: string | CanvasGpuColor): number {
  if (typeof c === "string") {
    if (c === lastColorStr) return lastColorPacked;
    const hit = packedColors.get(c);
    if (hit !== undefined) { lastColorStr = c; lastColorPacked = hit; return hit; }
  }
  const rgba = parseGpuColor(c);
  const packed = ((Math.round(rgba[0] * 255) & 255) | ((Math.round(rgba[1] * 255) & 255) << 8) | ((Math.round(rgba[2] * 255) & 255) << 16) | ((Math.round(rgba[3] * 255) & 255) << 24)) >>> 0;
  if (typeof c === "string") {
    if (packedColors.size >= 512) packedColors.clear();
    packedColors.set(c, packed);
    lastColorStr = c; lastColorPacked = packed;
  }
  return packed;
}

/** Creates a shelf-packed GPU texture atlas with free-slot reuse and LRU eviction. */
export function createGpuAtlas(size = 2048, factory?: (w: number, h: number) => HTMLCanvasElement): CanvasGpuAtlas {
  const source = factory ? factory(size, size) : Object.assign(document.createElement("canvas"), { width: size, height: size });
  source.width = size; source.height = size;
  const ctx = source.getContext("2d");
  const regions = new Map<string, CanvasAtlasRegion>();
  const free: Array<{ x: number; y: number; width: number; height: number }> = [];
  let curX = 1, curY = 1, rowH = 0, version = 0;

  const touch = (key: string, r: CanvasAtlasRegion): CanvasAtlasRegion => {
    regions.delete(key); regions.set(key, r); return r;
  };
  const takeFree = (pw: number, ph: number): { x: number; y: number } | undefined => {
    let bestIdx = -1, bestWaste = Infinity;
    for (let i = 0; i < free.length; i += 1) {
      const slot = free[i]!;
      if (slot.width < pw || slot.height < ph) continue;
      const waste = slot.width * slot.height - pw * ph;
      if (waste < bestWaste) { bestWaste = waste; bestIdx = i; if (waste === 0) break; }
    }
    if (bestIdx === -1) return undefined;
    const slot = free[bestIdx]!;
    free[bestIdx] = free[free.length - 1]!;
    free.pop();
    const remW = slot.width - pw - 1;
    if (remW >= 16) free.push({ x: slot.x + pw + 1, y: slot.y, width: remW, height: slot.height });
    return { x: slot.x, y: slot.y };
  };
  const alloc = (key: string, rw: number, rh: number): CanvasAtlasRegion | undefined => {
    const pw = Math.ceil(rw), ph = Math.ceil(rh);
    if (pw <= 0 || ph <= 0 || pw + 2 > size || ph + 2 > size) return undefined;
    let x = -1, y = -1;
    if (curX + pw + 1 <= size && curY + ph + 1 <= size) {
      x = curX; y = curY; curX += pw + 1; if (ph > rowH) rowH = ph;
    } else if (curX > 1 && curY + rowH + 1 + ph + 1 <= size) {
      curY += rowH + 1; curX = 1; rowH = ph; x = 1; y = curY; curX = 1 + pw + 1;
    } else {
      const recycled = takeFree(pw, ph);
      if (recycled) { x = recycled.x; y = recycled.y; }
      else {
        while (regions.size > 0) {
          const oldest = regions.entries().next().value!;
          regions.delete(oldest[0]);
          const o = oldest[1];
          free.push({ x: o.x, y: o.y, width: o.width, height: o.height });
          const fit = takeFree(pw, ph);
          if (fit) { x = fit.x; y = fit.y; break; }
        }
        if (x < 0) {
          free.length = 0; curX = 1 + pw + 1; curY = 1; rowH = ph; x = 1; y = 1;
          ctx?.clearRect(0, 0, size, size);
        }
      }
    }
    const region: CanvasAtlasRegion = { x, y, width: pw, height: ph, u0: x / size, v0: y / size, u1: (x + pw) / size, v1: (y + ph) / size };
    regions.set(key, region);
    return region;
  };

  return {
    source,
    size,
    get version() { return version; },
    get: (key) => { const r = regions.get(key); return r === undefined ? undefined : touch(key, r); },
    delete(key) {
      const r = regions.get(key);
      if (r === undefined) return;
      regions.delete(key);
      free.push({ x: r.x, y: r.y, width: r.width, height: r.height });
      version += 1;
    },
    clear() {
      regions.clear(); free.length = 0; curX = 1; curY = 1; rowH = 0; version += 1;
      ctx?.clearRect(0, 0, size, size);
    },
    packImage(key, image, width, height) {
      const existing = regions.get(key);
      if (existing !== undefined) return touch(key, existing);
      const r = alloc(key, width, height);
      if (!r || !ctx) return r;
      ctx.clearRect(r.x, r.y, r.width, r.height);
      ctx.drawImage(image, r.x, r.y, r.width, r.height);
      version += 1;
      return r;
    },
    packText(key, draw, width, height, dpr = 1) {
      const existing = regions.get(key);
      if (existing !== undefined) return touch(key, existing);
      const sc = Math.max(1, dpr);
      const r = alloc(key, width * sc, height * sc);
      if (!r || !ctx) return r;
      ctx.save();
      try {
        ctx.clearRect(r.x, r.y, r.width, r.height);
        ctx.beginPath(); ctx.rect(r.x, r.y, r.width, r.height); ctx.clip();
        ctx.translate(r.x, r.y); ctx.scale(sc, sc);
        draw(ctx, width, height);
      } finally { ctx.restore(); }
      version += 1;
      return r;
    },
  };
}

/** Creates an instanced primitive batch backed by a growable 64B-stride buffer. */
export function createGpuBatch(initialCapacity = 256): CanvasGpuBatch {
  let cap = Math.max(16, initialCapacity);
  let ab = new ArrayBuffer(cap * IB);
  let f32 = new Float32Array(ab), u32 = new Uint32Array(ab), u16 = new Uint16Array(ab);
  let count = 0;
  const clips: Rect[] = [];
  let hasClip = false, clx = 0, cly = 0, clw = 0, clh = 0;
  const syncClip = (): void => {
    const top = clips[clips.length - 1];
    hasClip = top !== undefined;
    if (top !== undefined) { clx = top.x; cly = top.y; clw = top.width; clh = top.height; }
    else { clx = 0; cly = 0; clw = 0; clh = 0; }
  };

  const push = (x: number, y: number, w: number, h: number, fp: number, sp: number, sw: number, r: number, rot: number, k: number, uv?: CanvasAtlasRegion): void => {
    if (count >= cap) {
      cap *= 2;
      const nab = new ArrayBuffer(cap * IB), nf = new Float32Array(nab);
      nf.set(f32);
      ab = nab; f32 = nf; u32 = new Uint32Array(nab); u16 = new Uint16Array(nab);
    }
    const o = count * S;
    f32[o] = x; f32[o + 1] = y; f32[o + 2] = w; f32[o + 3] = h;
    u32[o + 4] = fp; u32[o + 5] = sp;
    f32[o + 6] = r; f32[o + 7] = sw; f32[o + 8] = rot; f32[o + 9] = k;
    if (hasClip) { f32[o + 10] = clx; f32[o + 11] = cly; f32[o + 12] = clw; f32[o + 13] = clh; }
    else { f32[o + 10] = 0; f32[o + 11] = 0; f32[o + 12] = 0; f32[o + 13] = 0; }
    if (uv) {
      const uo = o * 2 + 28;
      u16[uo] = Math.round(uv.u0 * 65535); u16[uo + 1] = Math.round(uv.v0 * 65535);
      u16[uo + 2] = Math.round(uv.u1 * 65535); u16[uo + 3] = Math.round(uv.v1 * 65535);
    } else { u32[o + 14] = 0; u32[o + 15] = 0; }
    count += 1;
  };
  const seg = (x1: number, y1: number, x2: number, y2: number, fp: number, w: number): void => {
    const dx = x2 - x1, dy = y2 - y1, tw = Math.hypot(dx, dy) + w;
    push((x1 + x2) * 0.5 - tw * 0.5, (y1 + y2) * 0.5 - w * 0.5, tw, w, fp, 0, 0, w * 0.5, Math.atan2(dy, dx), 2);
  };
  return {
    get count() { return count; },
    stride: S,
    get data() { return f32; },
    clear() { count = 0; clips.length = 0; syncClip(); },
    clip(rect) {
      if (!hasClip) clips.push(rect);
      else {
        const x = Math.max(clx, rect.x), y = Math.max(cly, rect.y);
        clips.push({ x, y, width: Math.max(0, Math.min(clx + clw, rect.x + rect.width) - x), height: Math.max(0, Math.min(cly + clh, rect.y + rect.height) - y) });
      }
      syncClip();
    },
    unclip() { clips.pop(); syncClip(); },
    rect: (x, y, w, h, f, st, sw = 0, r = 0, rot = 0) => push(x, y, w, h, packColor(f), st === undefined ? 0 : packColor(st), st === undefined ? 0 : sw, r, rot, 0),
    ellipse: (x, y, w, h, f, st, sw = 0, rot = 0) => push(x, y, w, h, packColor(f), st === undefined ? 0 : packColor(st), st === undefined ? 0 : sw, 0, rot, 1),
    line: (x1, y1, x2, y2, c, w) => seg(x1, y1, x2, y2, packColor(c), w),
    image: (x, y, w, h, uv, tint, r = 0, rot = 0) => push(x, y, w, h, tint === undefined ? WHITE_PACKED : packColor(tint), 0, 0, r, rot, 3, uv),
    polyline(pts, c, w, closed = false) {
      if (pts.length < 2) return;
      const fp = packColor(c);
      for (let i = 1; i < pts.length; i += 1) seg(pts[i - 1]!.x, pts[i - 1]!.y, pts[i]!.x, pts[i]!.y, fp, w);
      if (closed && pts.length > 2) seg(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y, pts[0]!.x, pts[0]!.y, fp, w);
    },
    bezier(p0, p1, p2, p3, c, w, segments) {
      const fp = packColor(c);
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y);
      const n = segments ?? Math.min(48, Math.max(8, Math.ceil(len / 8)));
      let px = p0.x, py = p0.y;
      for (let i = 1; i <= n; i += 1) {
        const t = i / n, u = 1 - t;
        const nx = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
        const ny = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
        seg(px, py, nx, ny, fp, w); px = nx; py = ny;
      }
    },
  };
}

const WGSL = `struct U{c:vec4<f32>,v:vec4<f32>};@group(0) @binding(0) var<uniform> u:U;@group(0) @binding(1) var sm:sampler;@group(0) @binding(2) var tx:texture_2d<f32>;
struct V{@builtin(position) p:vec4<f32>,@location(0) l:vec2<f32>,@location(1) h:vec2<f32>,@location(2) f:vec4<f32>,@location(3) s:vec4<f32>,@location(4) q:vec4<f32>,@location(5) w:vec2<f32>,@location(6) cl:vec4<f32>,@location(7) uv:vec2<f32>};
@vertex fn vs(@builtin(vertex_index) i:u32,@location(0) b:vec4<f32>,@location(1) f:vec4<f32>,@location(2) s:vec4<f32>,@location(3) q:vec4<f32>,@location(4) cl:vec4<f32>,@location(5) uvr:vec4<f32>)->V{
var c=array<vec2<f32>,6>(vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.),vec2(-1.,1.),vec2(1.,-1.),vec2(1.,1.));
let h=abs(b.zw)*.5;let ps=abs(b.zw)*u.v.w;let lod=q.w<.5&&min(ps.x,ps.y)<6.;
let ext=select(max(q.y,0.)*.5+u.v.z,0.,lod);let cs=cos(q.z);let sn=sin(q.z);
let ctr=(b.xy+b.zw*.5)*u.c.x+u.c.yz;
let rx=(abs(cs)*(h.x+ext)+abs(sn)*(h.y+ext))*u.c.x;let ry=(abs(sn)*(h.x+ext)+abs(cs)*(h.y+ext))*u.c.x;
if(ctr.x+rx<0.||ctr.x-rx>u.v.x||ctr.y+ry<0.||ctr.y-ry>u.v.y){return V(vec4(2.,2.,0.,1.),vec2(0.),h,f,s,vec4(q.xyz,-1.),vec2(0.),cl,vec2(0.));}
let l=c[i]*(h+vec2(ext));let wp=b.xy+b.zw*.5+vec2(l.x*cs-l.y*sn,l.x*sn+l.y*cs);let p=wp*u.c.x+u.c.yz;
let uv=mix(uvr.xy,uvr.zw,clamp(l/max(h,vec2(1e-4))*.5+.5,vec2(0.),vec2(1.)));
return V(vec4(p.x/u.v.x*2.-1.,1.-p.y/u.v.y*2.,0.,1.),l,h,f,s,vec4(q.xyz,select(q.w,-1.,lod)),wp,cl,uv);}
@fragment fn fs(v:V)->@location(0) vec4<f32>{
if(v.cl.z>0.&&(v.w.x<v.cl.x||v.w.x>v.cl.x+v.cl.z||v.w.y<v.cl.y||v.w.y>v.cl.y+v.cl.w)){discard;}
if(v.q.w<-.5){return vec4(v.f.rgb*v.f.a,v.f.a);}
let a=u.v.z;let h=max(v.h,vec2(1e-4));var d:f32;
if(v.q.w>.5&&v.q.w<1.5){let k=length(v.l/h);let g=length(v.l/(h*h));d=select((k-1.)*k/max(g,1e-4),-min(h.x,h.y),k<1e-4);}
else{let r=clamp(v.q.x,0.,min(h.x,h.y));let t=abs(v.l)-(h-vec2(r));d=length(max(t,vec2(0.)))+min(max(t.x,t.y),0.)-r;}
let fc=1.-smoothstep(-a,a,d);
if(v.q.w>2.5){let tc=textureSampleLevel(tx,sm,v.uv,0.);return tc*v.f*fc;}
let fp=vec4(v.f.rgb*v.f.a,v.f.a)*fc;var sp=vec4(0.);
if(v.q.y>0.&&v.s.a>0.){sp=vec4(v.s.rgb*v.s.a,v.s.a)*(1.-smoothstep(-a,a,abs(d)-v.q.y*.5));}
return sp+fp*(1.-sp.a);}`;

const GL_VS = `#version 300 es
uniform vec4 u_c,u_v;layout(location=0) in vec4 b;layout(location=1) in vec4 f;layout(location=2) in vec4 s;layout(location=3) in vec4 q;layout(location=4) in vec4 cl;layout(location=5) in vec4 uvr;
out vec2 l,h,wp,vuv;out vec4 vf,vs,vq,vcl;
void main(){const vec2 C[6]=vec2[6](vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.),vec2(-1.,1.),vec2(1.,-1.),vec2(1.,1.));
h=abs(b.zw)*.5;vec2 ps=abs(b.zw)*u_v.w;bool lod=q.w<.5&&min(ps.x,ps.y)<6.;
float ext=lod?0.:max(q.y,0.)*.5+u_v.z;float cs=cos(q.z),sn=sin(q.z);
vec2 ctr=(b.xy+b.zw*.5)*u_c.x+u_c.yz;
float rx=(abs(cs)*(h.x+ext)+abs(sn)*(h.y+ext))*u_c.x,ry=(abs(sn)*(h.x+ext)+abs(cs)*(h.y+ext))*u_c.x;
if(ctr.x+rx<0.||ctr.x-rx>u_v.x||ctr.y+ry<0.||ctr.y-ry>u_v.y){gl_Position=vec4(2.,2.,0.,1.);l=vec2(0.);wp=vec2(0.);vuv=vec2(0.);vf=f;vs=s;vcl=cl;vq=vec4(q.xyz,-1.);return;}
l=C[gl_VertexID]*(h+vec2(ext));wp=b.xy+b.zw*.5+vec2(l.x*cs-l.y*sn,l.x*sn+l.y*cs);vec2 p=wp*u_c.x+u_c.yz;
vuv=mix(uvr.xy,uvr.zw,clamp(l/max(h,vec2(1e-4))*.5+.5,vec2(0.),vec2(1.)));
gl_Position=vec4(p.x/u_v.x*2.-1.,1.-p.y/u_v.y*2.,0.,1.);vf=f;vs=s;vcl=cl;vq=vec4(q.xyz,lod?-1.:q.w);}`;

const GL_FS = `#version 300 es
precision highp float;uniform vec4 u_v;uniform sampler2D u_tex;in vec2 l,h,wp,vuv;in vec4 vf,vs,vq,vcl;out vec4 o;
void main(){if(vcl.z>0.&&(wp.x<vcl.x||wp.x>vcl.x+vcl.z||wp.y<vcl.y||wp.y>vcl.y+vcl.w))discard;
if(vq.w<-.5){o=vec4(vf.rgb*vf.a,vf.a);return;}
float a=u_v.z;vec2 s=max(h,vec2(1e-4));float d;
if(vq.w>.5&&vq.w<1.5){float k=length(l/s),g=length(l/(s*s));d=k<1e-4?-min(s.x,s.y):(k-1.)*k/max(g,1e-4);}
else{float r=clamp(vq.x,0.,min(s.x,s.y));vec2 t=abs(l)-(s-vec2(r));d=length(max(t,vec2(0.)))+min(max(t.x,t.y),0.)-r;}
float fc=1.-smoothstep(-a,a,d);
if(vq.w>2.5){o=texture(u_tex,vuv)*vf*fc;return;}
vec4 fp=vec4(vf.rgb*vf.a,vf.a)*fc,sp=vec4(0.);
if(vq.y>0.&&vs.a>0.)sp=vec4(vs.rgb*vs.a,vs.a)*(1.-smoothstep(-a,a,abs(d)-vq.y*.5));
o=sp+fp*(1.-sp.a);}`;

async function tryGpu(o: CanvasBackendOptions): Promise<GpuProbeOk | { readonly ok: false; readonly reason: string }> {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as unknown as { readonly gpu?: { requestAdapter(opts?: unknown): Promise<GpuAdp | null>; getPreferredCanvasFormat(): string } }).gpu;
  if (!nav?.requestAdapter || !nav.getPreferredCanvasFormat) return { ok: false, reason: "no-navigator-gpu" };
  let adp: GpuAdp | null;
  try { adp = await nav.requestAdapter({ powerPreference: o.powerPreference ?? "high-performance", ...(o.allowSoftwareAdapter === true ? {} : { forceFallbackAdapter: false }) }); }
  catch { return { ok: false, reason: "adapter-request-failed" }; }
  if (adp === null) return { ok: false, reason: "no-adapter" };
  const i = adp.info;
  const label = i ? [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(" ") || undefined : undefined;
  const isFallback = adp.isFallbackAdapter === true || i?.isFallbackAdapter === true || (label !== undefined && SW_RE.test(label));
  if (isFallback && o.allowSoftwareAdapter !== true) return { ok: false, reason: "software-adapter-rejected" };
  const maxBuf = adp.limits?.maxBufferSize;
  if (typeof maxBuf === "number" && maxBuf < (o.minBufferSize ?? 4 * 1024 * 1024)) return { ok: false, reason: "insufficient-limits" };
  const tileBased = typeof i?.vendor === "string" && TILE_VENDORS.has(i.vendor.toLowerCase());
  try {
    const dev = await adp.requestDevice(typeof maxBuf === "number" ? { requiredLimits: { maxBufferSize: maxBuf } } : undefined);
    return { ok: true, device: dev, adapter: label, isFallback, tileBased, format: nav.getPreferredCanvasFormat() };
  } catch { return { ok: false, reason: "device-request-failed" }; }
}

function setUniforms<T extends CanvasElement>(u: Float32Array, f: CanvasRenderFrame<T>): void {
  const s = f.camera.scale > 0 && Number.isFinite(f.camera.scale) ? f.camera.scale : 1;
  const sDpr = Math.max(s * Math.max(f.ratio.x, f.ratio.y, 1), 1e-4);
  u[0] = s; u[1] = f.camera.offset.x; u[2] = f.camera.offset.y;
  u[4] = Math.max(f.viewport.width, 1); u[5] = Math.max(f.viewport.height, 1);
  u[6] = 1 / sDpr; u[7] = sDpr;
}

function orderFor(pref: CanvasBackendOptions["preferred"]): readonly CanvasBackendKind[] {
  return typeof pref === "string" ? (pref === "auto" ? DEFAULT_ORDER : [pref]) : (pref ?? DEFAULT_ORDER);
}

function rgbaUnpack(u: Uint32Array, idx: number): string {
  const p = u[idx]!;
  return `rgba(${p & 255},${(p >>> 8) & 255},${(p >>> 16) & 255},${((p >>> 24) & 255) / 255})`;
}

/** Probes runtime GPU capabilities without touching any live `<canvas>` element. */
export async function probeCanvasBackend(options: CanvasBackendOptions = {}): Promise<CanvasBackendInfo> {
  const order = orderFor(options.preferred), attempts: CanvasBackendAttempt[] = [];
  for (const kind of order) {
    if (kind === "webgpu") {
      const r = await tryGpu(options);
      if (r.ok) {
        r.device.destroy();
        attempts.push({ kind, ok: true, reason: "selected" });
        return { kind, adapter: r.adapter, isFallbackAdapter: r.isFallback, tileBasedGpu: r.tileBased, attempts };
      }
      attempts.push({ kind, ok: false, reason: r.reason });
    } else if (kind === "webgl2") {
      const ok = typeof WebGL2RenderingContext !== "undefined";
      attempts.push({ kind, ok, reason: ok ? "available" : "no-webgl2-global" });
      if (ok) return { kind, attempts };
    } else {
      attempts.push({ kind: "2d", ok: true, reason: "fallback" });
      return { kind: "2d", attempts };
    }
  }
  return { kind: order[0] ?? "2d", attempts };
}

function createRetainedState<T extends CanvasElement>(enc: CanvasGpuEncoder<T>) {
  const batch = createGpuBatch();
  const patchBatch = createGpuBatch(4);
  const idToSlot = new Map<string, number>();
  let patchable = true, sceneCount = 0, sceneElementCount = 0;

  const prepare = (
    f: CanvasRenderFrame<T>,
    onPatchSlot: (slot: number, src: Float32Array) => void,
  ): { readonly mode: "retained" | "patch" | "full" | "needsFull"; readonly totalCount: number; readonly drawn: number; readonly overlay: boolean } => {
    if (f.retained === true && enc.encodeOverlay === undefined) {
      return { mode: "retained", totalCount: sceneCount, drawn: sceneElementCount, overlay: false };
    }
    if (f.dirtyIds !== undefined && !f.structureDirty && enc.encodeOverlay === undefined) {
      if (!patchable || f.dirtyIds.size === 0) return { mode: "needsFull", totalCount: 0, drawn: 0, overlay: false };
      for (let i = 0; i < f.elements.length; i += 1) {
        const el = f.elements[i]!, slot = idToSlot.get(el.id);
        if (slot === undefined) return { mode: "needsFull", totalCount: 0, drawn: 0, overlay: false };
        patchBatch.clear(); enc.encode(patchBatch, el, f.camera);
        if (patchBatch.count !== 1) return { mode: "needsFull", totalCount: 0, drawn: 0, overlay: false };
        const base = slot * S;
        for (let k = 0; k < S; k += 1) batch.data[base + k] = patchBatch.data[k]!;
        onPatchSlot(slot, patchBatch.data);
      }
      return { mode: "patch", totalCount: sceneCount, drawn: sceneElementCount, overlay: false };
    }
    batch.clear(); idToSlot.clear(); patchable = true;
    for (let i = 0; i < f.elements.length; i += 1) {
      const el = f.elements[i]!, start = batch.count;
      enc.encode(batch, el, f.camera);
      if (batch.count - start === 1) idToSlot.set(el.id, start);
      else patchable = false;
    }
    sceneCount = batch.count; sceneElementCount = f.elements.length;
    const overlay = enc.encodeOverlay !== undefined;
    if (overlay) enc.encodeOverlay!(batch, f.camera);
    return { mode: "full", totalCount: batch.count, drawn: f.elements.length, overlay };
  };

  return { batch, prepare, get sceneCount() { return sceneCount; } };
}

function initWebGpu<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  enc: CanvasGpuEncoder<T>,
  probe: GpuProbeOk,
  attempts: CanvasBackendAttempt[],
  o: CanvasBackendOptions,
): CanvasRenderBackend<T> | undefined {
  let ctx: GpuCtx | null = null;
  try { ctx = canvas.getContext("webgpu") as unknown as GpuCtx | null; } catch { ctx = null; }
  if (!ctx?.configure) { probe.device.destroy(); return undefined; }

  let cur = probe, pipe: { getBindGroupLayout(i: number): unknown }, uBuf: GpuBuf, iBuf: GpuBuf, bg: unknown;
  let tex: GpuTex | null = null, sampler: unknown = null, texSize = 0, texVer = -1;
  let bundle: unknown | null = null, bundleCount = -1;
  let destroyed = false, lost = false;
  const retained = createRetainedState(enc);
  const attrs: readonly [number, string][] = [[0, "float32x4"], [16, "unorm8x4"], [20, "unorm8x4"], [24, "float32x4"], [40, "float32x4"], [56, "unorm16x4"]];

  const setup = (p: GpuProbeOk, restoreDataBytes: number): boolean => {
    try {
      const dev = p.device;
      ctx!.configure({ device: dev, format: p.format, alphaMode: "premultiplied" });
      const mod = dev.createShaderModule({ code: WGSL });
      const blend = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" } };
      pipe = dev.createRenderPipeline({
        layout: "auto",
        vertex: { module: mod, entryPoint: "vs", buffers: [{ arrayStride: IB, stepMode: "instance", attributes: attrs.map(([offset, format], shaderLocation) => ({ shaderLocation, offset, format })) }] },
        fragment: { module: mod, entryPoint: "fs", targets: [{ format: p.format, blend }] },
        primitive: { topology: "triangle-list" },
      });
      uBuf = dev.createBuffer({ size: 32, usage: 0x48 });
      iBuf = dev.createBuffer({ size: Math.max(256 * IB, restoreDataBytes), usage: 0x28 });
      const sz = enc.atlas?.size ?? 1;
      texSize = sz; texVer = -1;
      tex = dev.createTexture?.({ size: [sz, sz, 1], format: "rgba8unorm", usage: 0x16 }) ?? null;
      sampler = dev.createSampler?.({ magFilter: "linear", minFilter: "linear" }) ?? {};
      bg = dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: tex ? [{ binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: sampler }, { binding: 2, resource: tex.createView() }] : [{ binding: 0, resource: { buffer: uBuf } }],
      });
      cur = p; bundle = null; bundleCount = -1;
      if (restoreDataBytes > 0) dev.queue.writeBuffer(iBuf, 0, retained.batch.data.buffer, retained.batch.data.byteOffset, restoreDataBytes);
      void dev.lost?.then((info) => {
        if (destroyed || info.reason === "destroyed") return;
        lost = true;
        o.onLost?.({ kind: "webgpu", reason: info.message ?? info.reason ?? "device-lost" });
        void tryGpu(o).then((next) => {
          if (destroyed) { if (next.ok) next.device.destroy(); return; }
          if (!next.ok) return;
          uBuf.destroy(); iBuf.destroy(); tex?.destroy();
          if (!setup(next, retained.sceneCount * IB)) { next.device.destroy(); return; }
          lost = false;
          o.onRestored?.({ kind: "webgpu" });
        });
      });
      return true;
    } catch { return false; }
  };

  if (!setup(probe, 0)) { probe.device.destroy(); return undefined; }

  const syncAtlas = (dev: GpuDev): void => {
    const atlas = enc.atlas;
    if (!atlas || texverOk()) return;
    function texverOk() { return atlas!.size === texSize && atlas!.version === texVer; }
    if (atlas.size !== texSize && dev.createTexture) {
      tex?.destroy();
      texSize = atlas.size;
      tex = dev.createTexture({ size: [texSize, texSize, 1], format: "rgba8unorm", usage: 0x16 });
      bg = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: sampler }, { binding: 2, resource: tex.createView() }] });
      bundle = null;
    }
    if (tex && typeof dev.queue.copyExternalImageToTexture === "function") {
      dev.queue.copyExternalImageToTexture({ source: atlas.source }, { texture: tex, premultipliedAlpha: true }, [atlas.size, atlas.size]);
    }
    texVer = atlas.version;
  };

  const u = new Float32Array(8), cc = enc.clearColor ?? ZERO;
  const clearValue = { r: cc[0] * cc[3], g: cc[1] * cc[3], b: cc[2] * cc[3], a: cc[3] };
  attempts.push({ kind: "webgpu", ok: true, reason: "selected" });

  return {
    info: { kind: "webgpu", adapter: probe.adapter, isFallbackAdapter: probe.isFallback, tileBasedGpu: probe.tileBased, attempts },
    supportsRetained: true,
    get lost() { return lost; },
    render(f) {
      if (destroyed || lost) return { drawn: 0, overlay: false };
      const dev = cur.device;
      syncAtlas(dev);
      const res = retained.prepare(f, (slot, src) => dev.queue.writeBuffer(iBuf, slot * IB, src.buffer, src.byteOffset, IB));
      if (res.mode === "needsFull") return { drawn: 0, overlay: false, needsFull: true };
      setUniforms(u, f);
      dev.queue.writeBuffer(uBuf, 0, u.buffer, u.byteOffset, u.byteLength);
      if (res.mode === "full") {
        const bytes = res.totalCount * IB;
        if (bytes > iBuf.size) { iBuf.destroy(); iBuf = dev.createBuffer({ size: Math.max(bytes, iBuf.size * 2), usage: 0x28 }); bundle = null; }
        if (bytes > 0) dev.queue.writeBuffer(iBuf, 0, retained.batch.data.buffer, retained.batch.data.byteOffset, (bytes + 3) & ~3);
        if (bundleCount !== res.totalCount) bundle = null;
      }
      const ce = dev.createCommandEncoder();
      const pass = ce.beginRenderPass({ colorAttachments: [{ view: ctx!.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue }] });
      if (res.totalCount > 0) {
        if (!res.overlay && typeof dev.createRenderBundleEncoder === "function" && typeof pass.executeBundles === "function") {
          if (bundle === null) {
            const rbe = dev.createRenderBundleEncoder({ colorFormats: [cur.format] });
            rbe.setPipeline(pipe); rbe.setBindGroup(0, bg); rbe.setVertexBuffer(0, iBuf); rbe.draw(6, res.totalCount, 0, 0);
            bundle = rbe.finish(); bundleCount = res.totalCount;
          }
          pass.executeBundles([bundle]);
        } else {
          pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.setVertexBuffer(0, iBuf); pass.draw(6, res.totalCount, 0, 0);
        }
      }
      pass.end();
      dev.queue.submit([ce.finish()]);
      return { drawn: res.drawn, overlay: res.overlay };
    },
    destroy() { if (!destroyed) { destroyed = true; bundle = null; tex?.destroy(); uBuf.destroy(); iBuf.destroy(); cur.device.destroy(); } },
  };
}

function initWebGl2<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  enc: CanvasGpuEncoder<T>,
  attempts: CanvasBackendAttempt[],
  o: CanvasBackendOptions,
): CanvasRenderBackend<T> | undefined {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true, antialias: true, premultipliedAlpha: true,
      preserveDrawingBuffer: o.preserveDrawingBuffer ?? false,
      failIfMajorPerformanceCaveat: o.failIfMajorPerformanceCaveat ?? false,
      powerPreference: o.powerPreference ?? "high-performance",
    }) as WebGL2RenderingContext | null;
  } catch { gl = null; }
  if (!gl || gl.isContextLost()) return undefined;
  let prog: WebGLProgram | null = null, vao: WebGLVertexArrayObject | null = null, vbo: WebGLBuffer | null = null, glTex: WebGLTexture | null = null;
  let uC: WebGLUniformLocation | null = null, uV: WebGLUniformLocation | null = null, capBytes = 0, texVer = -1;
  const retained = createRetainedState(enc);

  const compile = (type: number, src: string): WebGLShader | null => {
    const s = gl!.createShader(type);
    if (!s) return null;
    gl!.shaderSource(s, src); gl!.compileShader(s);
    if (gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) return s;
    gl!.deleteShader(s); return null;
  };
  const build = (restoreBytes: number): boolean => {
    const vs = compile(gl.VERTEX_SHADER, GL_VS), fs = compile(gl.FRAGMENT_SHADER, GL_FS);
    if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return false; }
    const p = gl.createProgram();
    if (!p) return false;
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return false; }
    prog = p; uC = gl.getUniformLocation(p, "u_c"); uV = gl.getUniformLocation(p, "u_v");
    vao = gl.createVertexArray(); vbo = gl.createBuffer(); glTex = gl.createTexture?.() ?? null;
    capBytes = Math.max(256 * IB, restoreBytes); texVer = -1;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, capBytes, gl.DYNAMIC_DRAW);
    if (restoreBytes > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, retained.batch.data.subarray(0, retained.sceneCount * S));
    const specs: readonly [number, number, boolean, number][] = [
      [4, gl.FLOAT, false, 0], [4, gl.UNSIGNED_BYTE, true, 16], [4, gl.UNSIGNED_BYTE, true, 20],
      [4, gl.FLOAT, false, 24], [4, gl.FLOAT, false, 40], [4, gl.UNSIGNED_SHORT, true, 56],
    ];
    for (let i = 0; i < specs.length; i += 1) {
      const [sz, tp, norm, off] = specs[i]!;
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, sz, tp, norm, IB, off); gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    if (glTex) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    }
    gl.useProgram(p);
    const uTex = gl.getUniformLocation(p, "u_tex");
    if (uTex) gl.uniform1i(uTex, 0);
    return true;
  };
  if (!build(0)) { if (prog) gl.deleteProgram(prog); return undefined; }

  let destroyed = false, lost = false;
  const onLost = (e: Event): void => { e.preventDefault(); lost = true; o.onLost?.({ kind: "webgl2", reason: "webglcontextlost" }); };
  const onRestored = (): void => { if (destroyed) return; lost = !build(retained.sceneCount * IB); if (!lost) o.onRestored?.({ kind: "webgl2" }); };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const u = new Float32Array(8), cc = enc.clearColor ?? ZERO;
  attempts.push({ kind: "webgl2", ok: true, reason: "selected" });
  return {
    info: { kind: "webgl2", attempts },
    supportsRetained: true,
    get lost() { return lost; },
    render(f) {
      if (destroyed || lost || !prog || !vao || !vbo) return { drawn: 0, overlay: false };
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const atlas = enc.atlas;
      if (atlas && glTex && atlas.version !== texVer) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.source);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        texVer = atlas.version;
      }
      const res = retained.prepare(f, (slot, src) => gl!.bufferSubData(gl!.ARRAY_BUFFER, slot * IB, src.subarray(0, S)));
      if (res.mode === "needsFull") return { drawn: 0, overlay: false, needsFull: true };
      setUniforms(u, f);
      gl.viewport(0, 0, Math.max(canvas.width, 1), Math.max(canvas.height, 1));
      gl.clearColor(cc[0] * cc[3], cc[1] * cc[3], cc[2] * cc[3], cc[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (res.totalCount > 0) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(prog);
        gl.uniform4f(uC, u[0]!, u[1]!, u[2]!, u[3]!); gl.uniform4f(uV, u[4]!, u[5]!, u[6]!, u[7]!);
        gl.bindVertexArray(vao);
        if (res.mode === "full") {
          const bytes = res.totalCount * IB;
          if (bytes > capBytes) { capBytes = Math.max(bytes, capBytes * 2); gl.bufferData(gl.ARRAY_BUFFER, capBytes, gl.DYNAMIC_DRAW); }
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, retained.batch.data.subarray(0, res.totalCount * S));
        }
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, res.totalCount);
        gl.bindVertexArray(null);
      }
      return { drawn: res.drawn, overlay: res.overlay };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
      if (glTex) gl.deleteTexture?.(glTex); if (vbo) gl.deleteBuffer(vbo); if (vao) gl.deleteVertexArray(vao); if (prog) gl.deleteProgram(prog);
    },
  };
}

function init2d<T extends CanvasElement>(canvas: HTMLCanvasElement, enc: CanvasGpuEncoder<T>, attempts: CanvasBackendAttempt[]): CanvasRenderBackend<T> | undefined {
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext("2d"); } catch { ctx = null; }
  if (!ctx) return undefined;
  const batch = createGpuBatch(), cc = enc.clearColor;
  attempts.push({ kind: "2d", ok: true, reason: "selected" });
  return {
    info: { kind: "2d", attempts },
    supportsRetained: false,
    lost: false,
    render(f) {
      batch.clear();
      for (let i = 0; i < f.elements.length; i += 1) enc.encode(batch, f.elements[i]!, f.camera);
      const overlay = enc.encodeOverlay !== undefined;
      if (overlay) enc.encodeOverlay!(batch, f.camera);
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (cc && cc[3] > 0) { ctx.fillStyle = `rgba(${Math.round(cc[0] * 255)},${Math.round(cc[1] * 255)},${Math.round(cc[2] * 255)},${cc[3]})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.setTransform(f.ratio.x, 0, 0, f.ratio.y, 0, 0);
        ctx.translate(f.camera.offset.x, f.camera.offset.y); ctx.scale(f.camera.scale, f.camera.scale);
        const d = batch.data, u = new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2), u16 = new Uint16Array(d.buffer, d.byteOffset, d.byteLength >> 1);
        for (let i = 0; i < batch.count; i += 1) {
          const o = i * S, x = d[o]!, y = d[o + 1]!, w = d[o + 2]!, h = d[o + 3]!, rad = d[o + 6]!, sw = d[o + 7]!, rot = d[o + 8]!, kind = d[o + 9]!, cw = d[o + 12]!;
          ctx.save();
          if (cw > 0) { ctx.beginPath(); ctx.rect(d[o + 10]!, d[o + 11]!, cw, d[o + 13]!); ctx.clip(); }
          if (rot !== 0) { ctx.translate(x + w * 0.5, y + h * 0.5); ctx.rotate(rot); ctx.translate(-(x + w * 0.5), -(y + h * 0.5)); }
          if (kind > 2.5 && enc.atlas) {
            const uo = o * 2 + 28, sz = enc.atlas.size;
            const sx = (u16[uo]! / 65535) * sz, sy = (u16[uo + 1]! / 65535) * sz, sww = ((u16[uo + 2]! - u16[uo]!) / 65535) * sz, sh = ((u16[uo + 3]! - u16[uo + 1]!) / 65535) * sz;
            if (rad > 0 && typeof ctx.roundRect === "function") { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.clip(); }
            if (sww > 0 && sh > 0) ctx.drawImage(enc.atlas.source, sx, sy, sww, sh, x, y, w, h);
            ctx.restore(); continue;
          }
          ctx.beginPath();
          if (kind > 1.5) {
            const cy = y + h * 0.5, r = Math.abs(h) * 0.5;
            ctx.moveTo(x + r, cy); ctx.lineTo(x + w - r, cy); ctx.lineCap = "round"; ctx.lineWidth = Math.abs(h); ctx.strokeStyle = rgbaUnpack(u, o + 4); ctx.stroke();
            ctx.restore(); continue;
          }
          if (kind > 0.5) ctx.ellipse(x + w * 0.5, y + h * 0.5, Math.abs(w) * 0.5, Math.abs(h) * 0.5, 0, 0, Math.PI * 2);
          else if (rad > 0 && typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, rad);
          else ctx.rect(x, y, w, h);
          if ((u[o + 4]! >>> 24) > 0) { ctx.fillStyle = rgbaUnpack(u, o + 4); ctx.fill(); }
          if (sw > 0 && (u[o + 5]! >>> 24) > 0) { ctx.lineWidth = sw; ctx.strokeStyle = rgbaUnpack(u, o + 5); ctx.stroke(); }
          ctx.restore();
        }
      } finally { ctx.restore(); }
      return { drawn: f.elements.length, overlay };
    },
    destroy() {},
  };
}

/** Creates a rendering backend with autonomous capability probing (`webgpu` -> `webgl2` -> `2d`). */
export async function createCanvasBackend<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  encoder: CanvasGpuEncoder<T>,
  options: CanvasBackendOptions = {},
): Promise<CanvasRenderBackend<T>> {
  const order = orderFor(options.preferred), attempts: CanvasBackendAttempt[] = [];
  for (const kind of order) {
    if (kind === "webgpu") {
      const p = await tryGpu(options);
      if (p.ok) {
        const b = initWebGpu(canvas, encoder, p, attempts, options);
        if (b !== undefined) return b;
        attempts.push({ kind, ok: false, reason: "context-or-pipeline-failed" });
      } else attempts.push({ kind, ok: false, reason: p.reason });
    } else if (kind === "webgl2") {
      const b = initWebGl2(canvas, encoder, attempts, options);
      if (b !== undefined) return b;
      attempts.push({ kind, ok: false, reason: "context-or-shader-failed" });
    } else {
      const b = init2d(canvas, encoder, attempts);
      if (b !== undefined) return b;
      attempts.push({ kind: "2d", ok: false, reason: "context-unavailable" });
    }
  }
  const summary = attempts.map((a) => `${a.kind}:${a.reason}`).join(", ");
  const head = order.length === 1 ? `${order[0]} unavailable` : "no rendering backend available";
  throw new Error(`createCanvasBackend: ${head} (${summary})`);
}
