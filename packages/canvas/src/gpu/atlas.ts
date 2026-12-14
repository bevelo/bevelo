import type { CanvasAtlasRegion, CanvasGpuAtlas } from "./types";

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
