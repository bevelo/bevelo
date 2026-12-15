import { INK_BRUSHES, outlineNib } from "../pure/brushes";
import { sweepStroke } from "../pure/geometry";
import { createStampWalker, type InkStamp, type InkStampWalker } from "../pure/stamps";
import type { InkSample, InkStroke, Rect } from "../pure/types";
import type { InkCanvas, InkCanvasFactory, InkContext } from "./surface";
import { dabAtlas, dabAtlasVertical, maskTexture, PAPER_TEXELS, paperTexture } from "./textures";

/**
 * A pixel layer in world space: `ctx` maps world units to layer pixels, `x`/`y` is the world point
 * at the layer's top-left and `scale` is layer pixels per world unit.
 */
export interface InkLayer {
  readonly ctx: InkContext;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

/** Points `layer.ctx` back at plain world coordinates. */
export function resetLayerTransform(layer: InkLayer): void {
  layer.ctx.setTransform(layer.scale, 0, 0, layer.scale, -layer.x * layer.scale, -layer.y * layer.scale);
}


/** Starts a coverage layer as opaque black so canvas blend modes measure luminance exactly. */
export function prepareCoverage(layer: InkLayer): void {
  const ctx = layer.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, layer.width, layer.height);
  resetLayerTransform(layer);
}


const maskPixels = new WeakMap<InkCanvas, ImageData>();
const scratchByFactory = new WeakMap<InkCanvasFactory, { readonly canvas: InkCanvas; readonly ctx: InkContext }>();

function nextScratchSide(need: number): number {
  let side = 64;
  while (side < need) side *= 2;
  return side;
}

function pixelsOf(canvas: InkCanvas): ImageData | undefined {
  const known = maskPixels.get(canvas);
  if (known !== undefined) return known;
  const ctx = canvas.getContext("2d") as InkContext | null;
  if (ctx === null || typeof ctx.getImageData !== "function") return undefined;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  maskPixels.set(canvas, image);
  return image;
}

function repeatIndex(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function sampleMask(image: ImageData, u: number, v: number): number {
  const x = u * image.width - 0.5, y = v * image.height - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const at = (ix: number, iy: number) => image.data[(repeatIndex(iy, image.height) * image.width + repeatIndex(ix, image.width)) * 4 + 3]! / 255;
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty;
}

function smooth01(value: number): number {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}

function aspectU(u: number, aspect: number): number {
  const edge = 0.1875 / Math.max(aspect, 1e-5);
  if (u < edge) return u * aspect;
  if (u < 1 - edge) return (u - edge) * 0.625 / Math.max(1 - 2 * edge, 1e-5) + 0.1875;
  return 1 - (1 - u) * aspect;
}

/**
 * Canvas2D has no maximum-alpha blend mode, but it does have exact luminance blend modes. Coverage
 * is therefore accumulated as white intensity over opaque black; this one pass turns intensity into
 * alpha before paper, colour and erasures are applied.
 */
function coverageToAlpha(layer: InkLayer, alphaScale = 1): void {
  if (typeof layer.ctx.getImageData !== "function") return;
  const image = layer.ctx.getImageData(0, 0, layer.width, layer.height);
  const data = image.data;
  for (let at = 0; at < data.length; at += 4) {
    const coverage = Math.max(data[at]!, data[at + 1]!, data[at + 2]!);
    data[at] = 255;
    data[at + 1] = 255;
    data[at + 2] = 255;
    data[at + 3] = Math.round(coverage * alphaScale);
  }
  layer.ctx.putImageData(image, 0, 0);
}


/**
 * Paints the coverage of samples [from, to) in white. Swept brushes fill their outline in one path;
 * stamped brushes ask `walker` for the dabs up to `to`, so a walker shared across calls paints each
 * dab once.
 */
export function paintCoverage(
  layer: InkLayer,
  factory: InkCanvasFactory,
  stroke: Pick<InkStroke, "brush" | "nibAngle" | "size">,
  samples: readonly InkSample[],
  from: number,
  to: number,
  walker: InkStampWalker | undefined,
  terminal = true,
): void {
  const brush = INK_BRUSHES[stroke.brush];
  const ctx = layer.ctx;
  resetLayerTransform(layer);
  ctx.globalCompositeOperation = "source-over";
  if (brush.paint.kind === "swept" || walker === undefined) {
    const end = Math.min(to, samples.length);
    const start = Math.max(0, from);
    const uniform = end > start && samples.slice(start, end).every((sample) => Math.abs(sample.alpha - samples[start]!.alpha) < 1e-4);
    ctx.globalAlpha = 1;
    if (uniform || end - start <= 1) {
      const alpha = end > start ? samples[start]!.alpha : 1;
      const intensity = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
      const path = new Path2D();
      sweepStroke(path, samples, outlineNib(brush), stroke.nibAngle, from, to);
      ctx.globalCompositeOperation = "lighten";
      ctx.fillStyle = `rgb(${intensity},${intensity},${intensity})`;
      ctx.fill(path, "nonzero");
    } else {
      ctx.globalCompositeOperation = "lighten";
      for (let index = start; index < end; index += 1) {
        const alpha = index === start ? samples[index]!.alpha : (samples[index - 1]!.alpha + samples[index]!.alpha) / 2;
        const intensity = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
        const path = new Path2D();
        sweepStroke(path, samples, outlineNib(brush), stroke.nibAngle, index, index + 1);
        ctx.fillStyle = `rgb(${intensity},${intensity},${intensity})`;
        ctx.fill(path, "nonzero");
      }
    }
    return;
  }
  const paint = brush.paint;
  if (paint.kind !== "stamped") return;
  const byLayer: [InkStamp[], InkStamp[]] = [[], []];
  walker.walk(samples, to, (stamp) => byLayer[stamp.layer].push(stamp), terminal);
  if (terminal) {
    for (const stamps of byLayer) {
      for (let index = stamps.length - 1; index >= 0; index -= 1) {
        if (stamps[index]!.adjustEndCapAlpha && stamps[index]!.endpoint === 0) {
          stamps[index] = { ...stamps[index]!, endpoint: 2 };
          break;
        }
      }
    }
  }
  const scale = layer.scale;
  const drawLayer = (stamps: readonly InkStamp[], layerConfig: typeof paint | NonNullable<typeof paint.secondary>): void => {
    if (stamps.length === 0) return;
    const blend = layerConfig.particleBlend === "add" ? "lighter" : layerConfig.particleBlend === "max" ? "lighten" : "source-over";
    ctx.globalCompositeOperation = blend;
    const { canvas, size } = dabAtlas(factory, layerConfig.texture);
    const verticalAtlas = dabAtlasVertical(layerConfig.texture);
    let scratch = scratchByFactory.get(factory);
    const draw = (target: InkContext, stamp: InkStamp, ox: number, oy: number, alpha = Math.min(1, stamp.alpha)): void => {
      const cos = Math.cos(stamp.rotation) * scale, sin = Math.sin(stamp.rotation) * scale;
      target.setTransform(cos, sin, -sin, cos, (stamp.x - layer.x) * scale - ox, (stamp.y - layer.y) * scale - oy);
      target.globalAlpha = alpha;
      if (stamp.endpoint !== 0) {
        const slices = 16;
        const acrossX = stamp.length > stamp.width;
        for (let slice = 0; slice < slices; slice += 1) {
          const v0 = slice / slices, v1 = (slice + 1) / slices;
          const centre = (v0 + v1) / 2;
          const endScale = stamp.endpoint === 1 ? 2.5 - 2 * centre : 0.5 + 2 * centre;
          target.globalAlpha = alpha * endScale;
          if (acrossX) {
            target.drawImage(canvas, verticalAtlas ? v0 * size : (stamp.variant + v0) * size, verticalAtlas ? stamp.variant * size : 0, (v1 - v0) * size, size, -stamp.length / 2 + stamp.length * v0, -stamp.width / 2, stamp.length / slices + 0.08, stamp.width);
          } else {
            target.drawImage(canvas, verticalAtlas ? 0 : stamp.variant * size, (verticalAtlas ? stamp.variant * size : 0) + v0 * size, size, (v1 - v0) * size, -stamp.length / 2, -stamp.width / 2 + stamp.width * v0, stamp.length, stamp.width / slices + 0.08);
          }
        }
        return;
      }
      if (stamp.uvStart < 0 && Math.abs(stamp.aspect - 1) > 1e-4) {
        const slices = 16;
        for (let slice = 0; slice < slices; slice += 1) {
          const u0 = slice / slices, u1 = (slice + 1) / slices;
          const source0 = aspectU(u0, stamp.aspect), source1 = aspectU(u1, stamp.aspect);
          const destination0 = -stamp.length / 2 + stamp.length * u0;
          target.drawImage(canvas, verticalAtlas ? source0 * size : (stamp.variant + source0) * size, verticalAtlas ? stamp.variant * size : 0, (source1 - source0) * size, size, destination0, -stamp.width / 2, stamp.length / slices + 0.08, stamp.width);
        }
        return;
      }
      target.drawImage(canvas, verticalAtlas ? Math.max(0, stamp.uvStart) * size : (stamp.variant + Math.max(0, stamp.uvStart)) * size, verticalAtlas ? stamp.variant * size : 0, (stamp.uvEnd - Math.max(0, stamp.uvStart)) * size, size, -stamp.length / 2, -stamp.width / 2, stamp.length, stamp.width);
    };
    for (const stamp of stamps) {
      const exactParticles = layerConfig.particleBlend === "add" || layerConfig.particleBlend === "max";
      if (!exactParticles) {
        draw(ctx, stamp, 0, 0);
        continue;
      }
      const rotation = stamp.rotation;
      const c = Math.cos(rotation), sn = Math.sin(rotation);
      const hx = stamp.length / 2, hy = stamp.width / 2;
      const local = [[-hx, -hy], [hx, -hy], [-hx, hy], [hx, hy]] as const;
      const px = (stamp.x - layer.x) * scale, py = (stamp.y - layer.y) * scale;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of local) {
        const rx = x * c - y * sn, ry = x * sn + y * c;
        minX = Math.min(minX, px + rx * scale); maxX = Math.max(maxX, px + rx * scale);
        minY = Math.min(minY, py + ry * scale); maxY = Math.max(maxY, py + ry * scale);
      }
      const ox = Math.max(0, Math.floor(minX) - 1), oy = Math.max(0, Math.floor(minY) - 1);
      const width = Math.min(layer.width - ox, Math.ceil(maxX) + 1 - ox), height = Math.min(layer.height - oy, Math.ceil(maxY) + 1 - oy);
      if (width <= 0 || height <= 0) continue;
      if (scratch === undefined || scratch.canvas.width < width || scratch.canvas.height < height) {
        const scratchCanvas = factory(
          nextScratchSide(Math.max(width, scratch?.canvas.width ?? 0)),
          nextScratchSide(Math.max(height, scratch?.canvas.height ?? 0)),
        );
        scratch = { canvas: scratchCanvas, ctx: scratchCanvas.getContext("2d") as InkContext };
        scratchByFactory.set(factory, scratch);
      }
      const scratchCtx = scratch.ctx;
      scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
      scratchCtx.globalCompositeOperation = "source-over";
      scratchCtx.globalAlpha = 1;
      scratchCtx.fillStyle = "#000";
      scratchCtx.fillRect(0, 0, width, height);
      draw(scratchCtx, stamp, ox, oy, layerConfig.mask === undefined ? Math.min(1, stamp.alpha) : 1);
      if (layerConfig.mask !== undefined && typeof scratchCtx.getImageData === "function") {
        const maskImage = pixelsOf(maskTexture(factory, layerConfig.mask.texture));
        if (maskImage !== undefined) {
          const image = scratchCtx.getImageData(0, 0, width, height);
          const data = image.data;
          const first = brush.sizes[0] ?? stroke.size, last = brush.sizes.at(-1) ?? first;
          const weight = Math.max(-1, Math.min(1, -1 + 2 * (stroke.size - first) / Math.max(1e-9, last - first)));
          const maskScale = Math.max(1e-5, layerConfig.mask.scale * weight + layerConfig.mask.scaleConstant);
          const alpha = Math.min(1, stamp.alpha);
          for (let py = 0; py < height; py += 1) {
            const worldY = layer.y + (oy + py + 0.5) / scale;
            for (let px = 0; px < width; px += 1) {
              const at = (py * width + px) * 4;
              const particle = data[at]! / 255;
              if (particle <= 0) continue;
              const worldX = layer.x + (ox + px + 0.5) / scale;
              const inverseMaskScale = 1 / maskScale;
              const maskCenterScale = layerConfig.mask.movement * inverseMaskScale;
              const maskU = stamp.x * maskCenterScale + (worldX - stamp.x) * inverseMaskScale + stamp.maskX - 0.5 * maskCenterScale;
              const maskV = stamp.y * maskCenterScale + (worldY - stamp.y) * inverseMaskScale + stamp.maskY - 0.5 * maskCenterScale;
              const masked = 1 + (sampleMask(maskImage, maskU, maskV) - 1) * layerConfig.mask.depth;
              const value = particle * masked;
              const thresholded = value * smooth01((value - stamp.threshold) * 100);
              const coverage = Math.round(Math.min(1, thresholded * alpha) * 255);
              data[at] = coverage;
              data[at + 1] = coverage;
              data[at + 2] = coverage;
              data[at + 3] = 255;
            }
          }
          scratchCtx.putImageData(image, 0, 0);
        }
      }
      if (layerConfig.particleBlend === "add" || layerConfig.particleBlend === "max") {
        // Red is additive coverage and green is max coverage. Canvas2D blends channels
        // independently, so keeping the planes separate makes cross-frame accumulation match a
        // single full replay before the channels are combined into alpha.
        scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
        scratchCtx.globalAlpha = 1;
        scratchCtx.globalCompositeOperation = "multiply";
        scratchCtx.fillStyle = layerConfig.particleBlend === "max" ? "#0f0" : "#f00";
        scratchCtx.fillRect(0, 0, width, height);
      }
      scratchCtx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = blend;
      ctx.drawImage(scratch.canvas, 0, 0, width, height, ox, oy, width, height);
    }
    ctx.globalAlpha = 1;
  };
  drawLayer(byLayer[0], paint);
  if (paint.secondary !== undefined) drawLayer(byLayer[1], paint.secondary);
  ctx.globalAlpha = 1;
  resetLayerTransform(layer);
}

/** A fresh dab walker for a stroke, or undefined for brushes that sweep. */
export function walkerFor(stroke: Pick<InkStroke, "brush" | "seed" | "nibAngle">): InkStampWalker | undefined {
  const paint = INK_BRUSHES[stroke.brush].paint;
  return paint.kind === "stamped" ? createStampWalker(paint, stroke.seed, stroke.nibAngle) : undefined;
}

/**
 * Turns white coverage in `area` into finished ink: the paper's tooth takes its share, the colour
 * goes on, and erasures are cut out. The paper pattern is anchored to world coordinates, so a
 * stroke's grain does not move when the stroke is repainted at another zoom or position on the layer.
 */
export function finishLayer(layer: InkLayer, factory: InkCanvasFactory, stroke: Pick<InkStroke, "brush" | "color" | "erasures" | "size">, area: Rect): void {
  const brush = INK_BRUSHES[stroke.brush];
  const ctx = layer.ctx;
  ctx.globalAlpha = 1;
  resetLayerTransform(layer);
  coverageToAlpha(layer, brush.blendAlpha ?? 1);
  if (brush.grain !== undefined && brush.grain.depth > 0) {
    const pattern = ctx.createPattern(paperTexture(factory, brush.grain), "repeat");
    if (pattern !== null) {
      pattern.setTransform({ a: brush.grain.scale, b: 0, c: 0, d: brush.grain.scale, e: 0, f: 0 });
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = pattern;
      ctx.fillRect(area.x, area.y, area.width, area.height);
    }
  }
  if (brush.paint.kind === "stamped") {
    for (const stamped of [brush.paint, brush.paint.secondary]) {
      if (stamped?.mask === undefined || stamped.particleBlend === "add" || stamped.particleBlend === "max") continue;
      const pattern = ctx.createPattern(maskTexture(factory, stamped.mask.texture, stamped.mask.depth), "repeat");
      if (pattern !== null) {
        const first = brush.sizes[0] ?? stroke.size, last = brush.sizes.at(-1) ?? first;
        const weight = Math.max(-1, Math.min(1, -1 + 2 * (stroke.size - first) / Math.max(1e-9, last - first)));
        const texel = (stamped.mask.scale * weight + stamped.mask.scaleConstant) / PAPER_TEXELS;
        pattern.setTransform({ a: texel, b: 0, c: 0, d: texel, e: 0, f: 0 });
        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = pattern;
        ctx.fillRect(area.x, area.y, area.width, area.height);
      }
    }
  }
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = stroke.color;
  ctx.fillRect(area.x, area.y, area.width, area.height);
  if (stroke.erasures !== undefined && stroke.erasures.length > 0) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000";
    ctx.fillStyle = "#000";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const erasure of stroke.erasures) {
      const first = erasure.path[0];
      if (first === undefined) continue;
      ctx.lineWidth = erasure.width;
      ctx.beginPath();
      if (erasure.path.length === 1) {
        ctx.arc(first.x, first.y, erasure.width / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.moveTo(first.x, first.y);
      for (let index = 1; index < erasure.path.length; index += 1) ctx.lineTo(erasure.path[index]!.x, erasure.path[index]!.y);
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

/** The composite mode a stroke goes onto the board with. */
export function blendOf(stroke: Pick<InkStroke, "brush">): GlobalCompositeOperation {
  // A layer of coloured, partly transparent pixels composited with "multiply" darkens what is
  // below by the ink's colour in proportion to its coverage: a highlighter, with no pixel read back.
  return INK_BRUSHES[stroke.brush].blend === "multiply" ? "multiply" : "source-over";
}
