import type { Rect } from "../surface";
import type { CanvasAtlasRegion, CanvasGpuBatch } from "./types";
import { IB, S, WHITE_PACKED } from "./internal";
import { packColor } from "./color";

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
