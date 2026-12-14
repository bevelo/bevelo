import type { CanvasGpuColor } from "./types";
import { ZERO } from "./internal";

const colors = /* @__PURE__ */ new Map<string, CanvasGpuColor>();
const packedColors = /* @__PURE__ */ new Map<string, number>();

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

export function packColor(c: string | CanvasGpuColor): number {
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
