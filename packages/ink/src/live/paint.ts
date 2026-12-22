import { INK_BRUSHES, outlineNib } from "../pure/brushes";
import { sweepStroke } from "../pure/geometry";
import { createStampWalker, type InkStamp, type InkStampWalker } from "../pure/stamps";
import type { InkSample, InkStroke, Rect } from "../pure/types";
import { context2d, type InkCanvas, type InkCanvasFactory, type InkContext } from "./surface";
import { dabAtlas, maskTexture, paperTexture, texturePixels } from "./textures";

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


interface Scratch { readonly canvas: InkCanvas; readonly ctx: InkContext }
const scratchByFactory = new WeakMap<InkCanvasFactory, Scratch>();
const grainByFactory = new WeakMap<InkCanvasFactory, Scratch>();

function nextScratchSide(need: number): number {
  let side = 64;
  while (side < need) side *= 2;
  return side;
}

/** The factory's reusable canvas in `pool`, grown when it is smaller than asked. */
function scratchOf(pool: WeakMap<InkCanvasFactory, Scratch>, factory: InkCanvasFactory, width: number, height: number): Scratch {
  const known = pool.get(factory);
  if (known !== undefined && known.canvas.width >= width && known.canvas.height >= height) return known;
  const canvas = factory(
    nextScratchSide(Math.max(width, known?.canvas.width ?? 0)),
    nextScratchSide(Math.max(height, known?.canvas.height ?? 0)),
  );
  const scratch = { canvas, ctx: context2d(canvas) };
  pool.set(factory, scratch);
  return scratch;
}

function repeatIndex(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function sampleMask(image: ImageData, u: number, v: number): number {
  const { width, height, data } = image;
  const x = u * width - 0.5, y = v * height - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const left = repeatIndex(x0, width), right = left + 1 === width ? 0 : left + 1;
  const above = repeatIndex(y0, height), below = above + 1 === height ? 0 : above + 1;
  const top = data[(above * width + left) * 4 + 3]! * (1 - tx) + data[(above * width + right) * 4 + 3]! * tx;
  const bottom = data[(below * width + left) * 4 + 3]! * (1 - tx) + data[(below * width + right) * 4 + 3]! * tx;
  return (top + (bottom - top) * ty) / 255;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Crayon wax: the paper tooth sampled twice at crossed angles, so the tile's repeat does not show. */
function sampleCrossedMask(image: ImageData, u: number, v: number): number {
  const a = sampleMask(image, u * 0.62 - v * 0.26 + 0.13, u * 0.26 + v * 0.62 + 0.29);
  const b = sampleMask(image, u * 0.79 + v * 0.45 + 0.61, -u * 0.45 + v * 0.79 + 0.17);
  const mix = a * 0.44 + b * 0.56;
  return Math.min(1, Math.max(0, ((mix + (a * b - mix) * 0.50) - 0.11) / 0.68));
}

interface PixelBox { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** The layer pixels a dab covers, with a pixel of margin for its antialiased edge. */
function stampBox(stamp: InkStamp, layer: InkLayer): PixelBox {
  const c = Math.abs(Math.cos(stamp.rotation)), s = Math.abs(Math.sin(stamp.rotation));
  const hx = (stamp.length * c + stamp.width * s) / 2 * layer.scale, hy = (stamp.length * s + stamp.width * c) / 2 * layer.scale;
  const px = (stamp.x - layer.x) * layer.scale, py = (stamp.y - layer.y) * layer.scale;
  const x = Math.max(0, Math.floor(px - hx) - 1), y = Math.max(0, Math.floor(py - hy) - 1);
  return { x, y, width: Math.min(layer.width - x, Math.ceil(px + hx) + 1 - x), height: Math.min(layer.height - y, Math.ceil(py + hy) + 1 - y) };
}

type StampMask = NonNullable<Extract<(typeof INK_BRUSHES)[InkStroke["brush"]]["paint"], { kind: "stamped" }>["mask"]>;

/** World units one repeat of the mask covers at this stroke size. */
function maskScaleOf(brush: (typeof INK_BRUSHES)[InkStroke["brush"]], mask: StampMask, size: number): number {
  const first = brush.sizes[0] ?? size, last = brush.sizes.at(-1) ?? first;
  const weight = Math.max(-1, Math.min(1, -1 + 2 * (size - first) / Math.max(1e-9, last - first)));
  return Math.max(1e-5, mask.scale * weight + mask.scaleConstant);
}

/**
 * The mask over every pixel these dabs touch, when all of them see the same one: it is anchored to
 * the world and shares one origin. Dabs overlap about twelve deep, so evaluating it per dab would
 * repeat the same work for every pixel.
 */
function sharedMask(
  layer: InkLayer, factory: InkCanvasFactory, stamps: readonly InkStamp[], image: ImageData, mask: StampMask, maskScale: number,
): { readonly canvas: InkCanvas; readonly box: PixelBox } | undefined {
  const origin = stamps[0]!;
  if (mask.movement !== 1) return undefined;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stamp of stamps) {
    if (stamp.maskX !== origin.maskX || stamp.maskY !== origin.maskY || stamp.threshold !== 0) return undefined;
    const box = stampBox(stamp, layer);
    if (box.width <= 0 || box.height <= 0) continue;
    left = Math.min(left, box.x); top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
  }
  if (right <= left || bottom <= top) return undefined;
  const box = { x: left, y: top, width: right - left, height: bottom - top };
  const { canvas, ctx } = scratchOf(grainByFactory, factory, box.width, box.height);
  const pixels = ctx.createImageData(box.width, box.height);
  for (let y = 0; y < box.height; y += 1) {
    const v = (layer.y + (box.y + y + 0.5) / layer.scale) / maskScale + origin.maskY;
    for (let x = 0; x < box.width; x += 1) {
      const u = (layer.x + (box.x + x + 0.5) / layer.scale) / maskScale + origin.maskX;
      pixels.data[(y * box.width + x) * 4 + 3] = Math.round((1 + (sampleCrossedMask(image, u, v) - 1) * mask.depth) * 255);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return { canvas, box };
}

/**
 * Canvas2D has no maximum-alpha blend mode, but it does have exact luminance blend modes. Coverage
 * is therefore accumulated as white intensity over opaque black; this one pass turns intensity into
 * alpha before paper, colour and erasures are applied.
 */
function coverageToAlpha(layer: InkLayer): void {
  if (typeof layer.ctx.getImageData !== "function") return;
  const image = layer.ctx.getImageData(0, 0, layer.width, layer.height);
  const data = image.data;
  for (let at = 0; at < data.length; at += 4) {
    const coverage = Math.max(data[at]!, data[at + 1]!, data[at + 2]!);
    data[at] = 255;
    data[at + 1] = 255;
    data[at + 2] = 255;
    data[at + 3] = coverage;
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
    const path = new Path2D();
    sweepStroke(path, samples, outlineNib(brush), stroke.nibAngle, from, to);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.fill(path, "nonzero");
    return;
  }
  const paint = brush.paint;
  if (paint.kind !== "stamped") return;
  const byLayer: [InkStamp[], InkStamp[]] = [[], []];
  walker.walk(samples, to, (stamp) => byLayer[stamp.layer].push(stamp), terminal);
  const scale = layer.scale;
  const drawLayer = (stamps: readonly InkStamp[], layerConfig: typeof paint | NonNullable<typeof paint.secondary>): void => {
    if (stamps.length === 0) return;
    const blend = layerConfig.particleBlend === "add" ? "lighter" : layerConfig.particleBlend === "max" ? "lighten" : "source-over";
    ctx.globalCompositeOperation = blend;
    const { canvas, size } = dabAtlas(factory, layerConfig.texture);
    const draw = (target: InkContext, stamp: InkStamp, ox: number, oy: number, alpha = Math.min(1, stamp.alpha)): void => {
      const cos = Math.cos(stamp.rotation) * scale, sin = Math.sin(stamp.rotation) * scale;
      target.setTransform(cos, sin, -sin, cos, (stamp.x - layer.x) * scale - ox, (stamp.y - layer.y) * scale - oy);
      target.globalAlpha = alpha;
      target.drawImage(canvas, (stamp.variant + Math.max(0, stamp.uvStart)) * size, 0, (stamp.uvEnd - Math.max(0, stamp.uvStart)) * size, size, -stamp.length / 2, -stamp.width / 2, stamp.length, stamp.width);
    };
    const maskImage = layerConfig.mask && texturePixels(maskTexture(factory, layerConfig.mask.texture));
    const maskScale = layerConfig.mask ? maskScaleOf(brush, layerConfig.mask, stroke.size) : 1;
    const shared = layerConfig.mask && maskImage && blend === "source-over"
      ? sharedMask(layer, factory, stamps, maskImage, layerConfig.mask, maskScale)
      : undefined;
    for (const stamp of stamps) {
      const exactParticles = layerConfig.particleBlend === "add" || layerConfig.particleBlend === "max" || layerConfig.mask !== undefined;
      if (!exactParticles) {
        draw(ctx, stamp, 0, 0);
        continue;
      }
      const { x: ox, y: oy, width, height } = stampBox(stamp, layer);
      if (width <= 0 || height <= 0) continue;
      const scratch = scratchOf(scratchByFactory, factory, width, height);
      const scratchCtx = scratch.ctx;
      scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
      scratchCtx.globalCompositeOperation = "source-over";
      scratchCtx.globalAlpha = 1;
      if (shared !== undefined) {
        scratchCtx.clearRect(0, 0, width, height);
        draw(scratchCtx, stamp, ox, oy, 1);
        scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
        scratchCtx.globalCompositeOperation = "destination-in";
        scratchCtx.drawImage(shared.canvas, ox - shared.box.x, oy - shared.box.y, width, height, 0, 0, width, height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = Math.min(1, stamp.alpha);
        ctx.drawImage(scratch.canvas, 0, 0, width, height, ox, oy, width, height);
        continue;
      }
      scratchCtx.fillStyle = "#000";
      scratchCtx.fillRect(0, 0, width, height);
      draw(scratchCtx, stamp, ox, oy, layerConfig.mask === undefined ? Math.min(1, stamp.alpha) : 1);
      if (layerConfig.mask !== undefined && typeof scratchCtx.getImageData === "function") {
        if (maskImage !== undefined) {
          const image = scratchCtx.getImageData(0, 0, width, height);
          const data = image.data;
          const alpha = Math.min(1, stamp.alpha);
          const sourceOverMask = layerConfig.particleBlend !== "add" && layerConfig.particleBlend !== "max";
          for (let py = 0; py < height; py += 1) {
            const worldY = layer.y + (oy + py + 0.5) / scale;
            for (let px = 0; px < width; px += 1) {
              const at = (py * width + px) * 4;
              const particle = data[at]! / 255;
              if (particle <= 0) {
                if (sourceOverMask) data[at + 3] = 0;
                continue;
              }
              const worldX = layer.x + (ox + px + 0.5) / scale;
              const maskU = (stamp.x + (worldX - stamp.x) * layerConfig.mask.movement) / maskScale + stamp.maskX;
              const maskV = (stamp.y + (worldY - stamp.y) * layerConfig.mask.movement) / maskScale + stamp.maskY;
              let maskSample: number;
              if (layerConfig.mask.movement > 0.5) {
                maskSample = sampleCrossedMask(maskImage, maskU, maskV);
              } else {
                maskSample = sampleMask(maskImage, maskU, maskV);
              }
              const masked = 1 + (maskSample - 1) * layerConfig.mask.depth;
              const value = particle * masked;
              const thresholded = value * smoothstep(0, 1, (value - stamp.threshold) * 100);
              const coverage = Math.round(Math.min(1, thresholded * alpha) * 255);
              if (sourceOverMask) {
                data[at] = 255;
                data[at + 1] = 255;
                data[at + 2] = 255;
                data[at + 3] = coverage;
              } else {
                data[at] = coverage;
                data[at + 1] = coverage;
                data[at + 2] = coverage;
                data[at + 3] = 255;
              }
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
  coverageToAlpha(layer);
  if (brush.grain !== undefined && brush.grain.depth > 0) {
    const pattern = ctx.createPattern(paperTexture(factory, brush.grain), "repeat");
    if (pattern !== null) {
      pattern.setTransform({ a: brush.grain.scale, b: 0, c: 0, d: brush.grain.scale, e: 0, f: 0 });
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = pattern;
      ctx.fillRect(area.x, area.y, area.width, area.height);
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
