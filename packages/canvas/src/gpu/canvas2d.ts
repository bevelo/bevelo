import type { CanvasElement } from "../types";
import type { CanvasBackendAttempt } from "./types";
import type { CanvasBackendDevice, CanvasDeviceResources } from "./device";
import { rgbaUnpack, S } from "./internal";

/** Canvas 2D execution device for scene batches. */
export function init2d<T extends CanvasElement>(canvas: HTMLCanvasElement, resources: CanvasDeviceResources, attempts: CanvasBackendAttempt[]): CanvasBackendDevice<T> | undefined {
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext("2d"); } catch { ctx = null; }
  if (!ctx) return undefined;
  const cc = resources.clearColor;
  attempts.push({ kind: "2d", ok: true, reason: "selected" });
  return {
    info: { kind: "2d", attempts },
    supportsRetained: false,
    lost: false,
    execute(plan, f) {
      const batch = plan.batch;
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
          if (kind > 2.5 && resources.atlas) {
            const uo = o * 2 + 28, sz = resources.atlas.size;
            const sx = (u16[uo]! / 65535) * sz, sy = (u16[uo + 1]! / 65535) * sz, sww = ((u16[uo + 2]! - u16[uo]!) / 65535) * sz, sh = ((u16[uo + 3]! - u16[uo + 1]!) / 65535) * sz;
            if (rad > 0 && typeof ctx.roundRect === "function") { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.clip(); }
            if (sww > 0 && sh > 0) ctx.drawImage(resources.atlas.source, sx, sy, sww, sh, x, y, w, h);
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
      return { drawn: plan.drawn, overlay: plan.overlay };
    },
    destroy() {},
  };
}
