// Canvas 2D binding for ink paint plans.
// @experimental — may change in any minor release.

import { inkBrush } from "../pure/brushes";
import { planInkStroke, sampleInkAtDistance } from "../pure/layout";
import { lineEndPolygons } from "../pure/line-ends";
import { generateInkTextures } from "../pure/texture";
import type { InkBrushDefinition, InkBrushId, InkPaintPlan, InkStroke, InkTextureTile } from "../pure/types";

export type InkCanvasLike = HTMLCanvasElement | OffscreenCanvas;

/** Factory used to allocate temporary texture canvases. */
export type InkCanvasFactory = (width: number, height: number) => InkCanvasLike;

/** Options for the Canvas 2D ink renderer. */
export interface InkCanvas2DRendererOptions {
  readonly createCanvas?: InkCanvasFactory;
  readonly seed?: number;
}

function defaultCanvasFactory(width: number, height: number): InkCanvasLike {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas: InkCanvasLike): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Unable to allocate a Canvas 2D context");
  return context as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

function fillPolygon(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
): void {
  const first = points[0];
  if (first === undefined) return;
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) context.lineTo(points[i]!.x, points[i]!.y);
  context.closePath();
  context.fill();
}

/** Canvas 2D renderer with deterministic procedural texture caching. */
export class InkCanvas2DRenderer {
  private readonly createCanvas: InkCanvasFactory;
  private readonly seed: number;
  private readonly tiles = new Map<string, InkCanvasLike>();

  constructor(options: InkCanvas2DRendererOptions = {}) {
    this.createCanvas = options.createCanvas ?? defaultCanvasFactory;
    this.seed = options.seed ?? 1;
  }

  /** Drop cached tinted texture tiles. */
  clear(): void {
    this.tiles.clear();
  }

  /** Render a complete stroke into an existing context, preserving the caller's transform. */
  render(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, stroke: InkStroke, brush?: InkBrushDefinition): InkPaintPlan {
    const definition = brush ?? inkBrush(stroke.brush);
    const plan = planInkStroke(stroke, definition);
    this.renderPlan(context, plan);
    return plan;
  }

  /** Render a precomputed paint plan. */
  renderPlan(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, plan: InkPaintPlan): void {
    const previousAlpha = context.globalAlpha;
    const previousComposite = context.globalCompositeOperation;
    context.fillStyle = plan.color;
    context.globalAlpha = previousAlpha * plan.opacity;
    if (plan.brush.rendering.kind === "texture" && plan.brush.rendering.texture.blendMode === "multiply") {
      context.globalCompositeOperation = "multiply";
    }
    for (const polygon of plan.polygons) {
      context.globalAlpha = previousAlpha * plan.opacity * polygon.opacity;
      fillPolygon(context, polygon.points);
    }
    for (const stamp of plan.stamps) {
      const tile = this.tile(plan.brush, plan.color, stamp.variant, stamp.small, stamp.role);
      context.save();
      context.globalAlpha = previousAlpha * plan.opacity * stamp.opacity;
      const sliceTarget = Math.max(3, stamp.width * 0.45);
      const sliceCount = Math.min(32, Math.max(1, Math.ceil(stamp.length / sliceTarget)));
      const sourceX = stamp.textureStart * tile.width;
      const sourceWidth = Math.max(1, (stamp.textureEnd - stamp.textureStart) * tile.width);
      for (let slice = 0; slice < sliceCount; slice += 1) {
        const t0 = slice / sliceCount;
        const t1 = (slice + 1) / sliceCount;
        const d0 = stamp.startDistance + (stamp.endDistance - stamp.startDistance) * t0;
        const d1 = stamp.startDistance + (stamp.endDistance - stamp.startDistance) * t1;
        const p0 = plan.samples.length > 1 ? sampleInkAtDistance(plan.samples, d0) : undefined;
        const p1 = plan.samples.length > 1 ? sampleInkAtDistance(plan.samples, d1) : undefined;
        const x0 = p0?.x ?? stamp.x - Math.cos(stamp.angle) * stamp.length * (0.5 - t0);
        const y0 = p0?.y ?? stamp.y - Math.sin(stamp.angle) * stamp.length * (0.5 - t0);
        const x1 = p1?.x ?? stamp.x + Math.cos(stamp.angle) * stamp.length * (t1 - 0.5);
        const y1 = p1?.y ?? stamp.y + Math.sin(stamp.angle) * stamp.length * (t1 - 0.5);
        const dx = x1 - x0;
        const dy = y1 - y0;
        const sliceLength = Math.max(0.5, Math.hypot(dx, dy));
        const angle = Math.hypot(dx, dy) < 1e-9 ? stamp.angle : Math.atan2(dy, dx);
        const sliceWidth = p0 !== undefined && p1 !== undefined ? Math.max(0.5, ((p0.radius + p1.radius) / 2) * 2) : stamp.width;
        const sx = sourceX + sourceWidth * t0;
        const sw = Math.max(1, sourceWidth * (t1 - t0));
        context.save();
        context.globalAlpha = previousAlpha * plan.opacity * stamp.opacity;
        context.translate((x0 + x1) / 2, (y0 + y1) / 2);
        context.rotate(angle + stamp.rotation * 0.025);
        context.drawImage(tile, sx, 0, sw, tile.height, -sliceLength / 2, -sliceWidth / 2, sliceLength + 0.15, sliceWidth);
        context.restore();
      }
      context.restore();
    }
    context.globalCompositeOperation = previousComposite;
    context.fillStyle = plan.color;
    for (const end of plan.lineEnds) {
      context.save();
      context.translate(end.x, end.y);
      context.rotate(end.angle);
      context.globalAlpha = previousAlpha * plan.opacity;
      for (const polygon of lineEndPolygons(end.kind, end.width)) fillPolygon(context, polygon);
      context.restore();
    }
    context.globalAlpha = previousAlpha;
  }

  private tile(brush: InkBrushDefinition, color: string, variant: number, small: boolean, role: "start" | "middle" | "end"): InkCanvasLike {
    const key = `${brush.id}:${color}:${small ? "s" : "n"}:${variant}:${role}`;
    const cached = this.tiles.get(key);
    if (cached !== undefined) return cached;
    const set = generateInkTextures(brush, this.seed);
    const source = (small ? set.smallTiles : set.tiles)[variant % Math.max(1, small ? set.smallTiles.length : set.tiles.length)];
    if (source === undefined) throw new Error(`Brush ${brush.id} has no texture tiles`);
    const canvas = this.tintedTile(source, color, role);
    this.tiles.set(key, canvas);
    return canvas;
  }

  private tintedTile(tile: InkTextureTile, color: string, role: "start" | "middle" | "end"): InkCanvasLike {
    const base = this.createCanvas(tile.width, tile.height);
    const baseContext = context2d(base);
    const image = new ImageData(tile.width, tile.height);
    for (let i = 0; i < tile.data.length; i += 1) {
      image.data[i * 4] = 0;
      image.data[i * 4 + 1] = 0;
      image.data[i * 4 + 2] = 0;
      image.data[i * 4 + 3] = tile.data[i]!;
    }
    baseContext.putImageData(image, 0, 0);
    const tinted = this.createCanvas(tile.width, tile.height);
    const tintedContext = context2d(tinted);
    tintedContext.drawImage(base, 0, 0);
    tintedContext.globalCompositeOperation = "source-in";
    tintedContext.fillStyle = color;
    tintedContext.fillRect(0, 0, tile.width, tile.height);
    if (role !== "middle") {
      const fade = tintedContext.createLinearGradient(0, 0, tile.width, 0);
      if (role === "start") {
        fade.addColorStop(0, "rgba(0,0,0,0)");
        fade.addColorStop(0.35, "rgba(0,0,0,0.72)");
        fade.addColorStop(1, "rgba(0,0,0,1)");
      } else {
        fade.addColorStop(0, "rgba(0,0,0,1)");
        fade.addColorStop(0.65, "rgba(0,0,0,0.72)");
        fade.addColorStop(1, "rgba(0,0,0,0)");
      }
      tintedContext.globalCompositeOperation = "destination-in";
      tintedContext.fillStyle = fade;
      tintedContext.fillRect(0, 0, tile.width, tile.height);
    }
    return tinted;
  }
}

/** Render one stroke with a temporary renderer. */
export function renderInkStroke2D(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  stroke: InkStroke,
  brush?: InkBrushDefinition,
): InkPaintPlan {
  return new InkCanvas2DRenderer().render(context, stroke, brush);
}

/** Render a stroke by brush id without supplying a custom definition. */
export function renderInkBrush2D(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  brush: InkBrushId,
  stroke: Omit<InkStroke, "brush">,
): InkPaintPlan {
  return renderInkStroke2D(context, { ...stroke, brush }, inkBrush(brush));
}
