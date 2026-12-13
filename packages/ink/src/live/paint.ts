import { INK_BRUSHES, type InkBrush, type InkNib } from "../pure/brushes";
import { sweepStroke } from "../pure/geometry";
import { createStampWalker, type InkStamp, type InkStampWalker } from "../pure/stamps";
import type { InkSample, InkStroke, Rect } from "../pure/types";
import type { InkCanvasFactory, InkContext } from "./surface";
import { dabAtlas, paperTexture } from "./textures";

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

const ROUND: InkNib = { kind: "round" };

/** The nib a stroke is swept with; stamped brushes have none and fall back to a disc. */
export function nibOf(brush: InkBrush): InkNib {
  return brush.paint.kind === "swept" ? brush.paint.nib : ROUND;
}

/**
 * Paints the coverage of samples [from, to) in white. Swept brushes fill their outline in one path;
 * stamped brushes ask `walker` for the dabs up to `to`, so a walker shared across calls paints each
 * dab once.
 */
export function paintCoverage(
  layer: InkLayer,
  factory: InkCanvasFactory,
  stroke: Pick<InkStroke, "brush" | "nibAngle">,
  samples: readonly InkSample[],
  from: number,
  to: number,
  walker: InkStampWalker | undefined,
): void {
  const brush = INK_BRUSHES[stroke.brush];
  const ctx = layer.ctx;
  resetLayerTransform(layer);
  ctx.globalCompositeOperation = "source-over";
  if (brush.paint.kind === "swept" || walker === undefined) {
    const path = new Path2D();
    sweepStroke(path, samples, nibOf(brush), stroke.nibAngle, from, to);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.fill(path, "nonzero");
    return;
  }
  const { canvas, size } = dabAtlas(factory, brush.paint.texture);
  const s = layer.scale;
  const draw = (stamp: InkStamp) => {
    const cos = Math.cos(stamp.rotation) * s, sin = Math.sin(stamp.rotation) * s;
    ctx.setTransform(cos, sin, -sin, cos, (stamp.x - layer.x) * s, (stamp.y - layer.y) * s);
    ctx.globalAlpha = Math.min(1, stamp.alpha);
    ctx.drawImage(canvas, stamp.variant * size, 0, size, size, -stamp.length / 2, -stamp.width / 2, stamp.length, stamp.width);
  };
  walker.walk(samples, to, draw);
  ctx.globalAlpha = 1;
  resetLayerTransform(layer);
}

/** A fresh dab walker for a stroke, or undefined for brushes that sweep. */
export function walkerFor(stroke: Pick<InkStroke, "brush" | "seed">): InkStampWalker | undefined {
  const paint = INK_BRUSHES[stroke.brush].paint;
  return paint.kind === "stamped" ? createStampWalker(paint, stroke.seed) : undefined;
}

/**
 * Turns white coverage in `area` into finished ink: the paper's tooth takes its share, the colour
 * goes on, and erasures are cut out. The paper pattern is anchored to world coordinates, so a
 * stroke's grain does not move when the stroke is repainted at another zoom or position on the layer.
 */
export function finishLayer(layer: InkLayer, factory: InkCanvasFactory, stroke: Pick<InkStroke, "brush" | "color" | "erasures">, area: Rect): void {
  const brush = INK_BRUSHES[stroke.brush];
  const ctx = layer.ctx;
  ctx.globalAlpha = 1;
  if (brush.pooling !== undefined && brush.pooling > 0) {
    // The GPU levels a wash with a curve over coverage; here the layer is composited onto itself,
    // which raises alpha to 1 - (1 - a)^4: the same even film, without reading a pixel back.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    for (let pass = 0; pass < 2; pass += 1) ctx.drawImage(ctx.canvas as CanvasImageSource, 0, 0);
  }
  resetLayerTransform(layer);
  if (brush.grain !== undefined && brush.grain.depth > 0) {
    const pattern = ctx.createPattern(paperTexture(factory, brush.grain.depth), "repeat");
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
