// Overlay composition: host drawOverlay -> selection outline -> tool drawOverlay.
// @experimental — may change in any minor release.

import { unionRect } from "./surface";
import type { Point, Rect } from "./surface";
import type { Camera, CanvasElement, CanvasRenderer } from "./types";
import type { CanvasTool, ToolView } from "./tool";
import { NO_AREA } from "./geometry";
import { rotateHandlePoint, ROTATE_HANDLE_RADIUS_PX } from "./rotation";
import { handlePoints, handleTarget } from "./handles";

/** The colour selection outlines are drawn in. The same blue canvas-board used. */
export const SELECTION_COLOUR = "#93b4ff";

/** The outline is inset 4 / scale from each element's bounds; with its half-width that paints 5 / scale out. */
const OUTLINE_INSET = 4;
const OUTLINE_HALF_WIDTH = 1;

/** Corner handle size, hit radius, border width, and minimum screen size in CSS px. */
export const HANDLE_SIZE_PX = 8;
export const HANDLE_HIT_PX = 6;
export const HANDLE_BORDER_PX = 1;
export const MIN_SIZE_PX = 8;

/** The white a handle is filled with, over the bounds it sits on. */
const HANDLE_FILL = "#ffffff";

/** How the selection overlay looks. Every field is optional; the defaults are the dashed outline and square handles. */
export interface CanvasSelectionStyle {
  /** Outline and handle border colour. */
  readonly colour?: string;
  /** Outline width in CSS px. */
  readonly outlineWidthPx?: number;
  /** Outline dash in CSS px; an empty array draws a solid line. */
  readonly outlineDashPx?: readonly number[];
  /** How far outside each element's bounds the outline sits, in CSS px. */
  readonly outlineInsetPx?: number;
  /** Handle shape. */
  readonly handleShape?: "square" | "circle";
  /** Handle diameter or side in CSS px. */
  readonly handleSizePx?: number;
  /** Handle fill. */
  readonly handleFill?: string;
  /** Handle border colour; defaults to `colour`. */
  readonly handleStroke?: string;
  /** Rotate handle fill; defaults to `handleFill`. */
  readonly rotateHandleFill?: string;
  /** Whether a stem joins the rotate handle to the outline. */
  readonly rotateHandleStem?: boolean;
  /** Marquee fill; `transparent` leaves it unfilled. */
  readonly marqueeFill?: string;
  /** Marquee border colour; defaults to `colour`. */
  readonly marqueeStroke?: string;
  /** Marquee border width in CSS px. */
  readonly marqueeWidthPx?: number;
  /** Marquee border dash in CSS px; an empty array draws a solid line. */
  readonly marqueeDashPx?: readonly number[];
  /** Whether the marquee selects what it touches while it is dragged, rather than on release. */
  readonly marqueeSelectsWhileDragging?: boolean;
}

/** A selection style with every field filled in. */
export type ResolvedSelectionStyle = Required<CanvasSelectionStyle>;

/** Fills a partial selection style with the defaults. */
export function resolveSelectionStyle(style: CanvasSelectionStyle | undefined): ResolvedSelectionStyle {
  const colour = style?.colour ?? SELECTION_COLOUR;
  const handleFill = style?.handleFill ?? HANDLE_FILL;
  return {
    colour,
    outlineWidthPx: style?.outlineWidthPx ?? OUTLINE_HALF_WIDTH * 2,
    outlineDashPx: style?.outlineDashPx ?? [6, 4],
    outlineInsetPx: style?.outlineInsetPx ?? OUTLINE_INSET,
    handleShape: style?.handleShape ?? "square",
    handleSizePx: style?.handleSizePx ?? HANDLE_SIZE_PX,
    handleFill,
    handleStroke: style?.handleStroke ?? colour,
    rotateHandleFill: style?.rotateHandleFill ?? handleFill,
    rotateHandleStem: style?.rotateHandleStem ?? true,
    marqueeFill: style?.marqueeFill ?? "transparent",
    marqueeStroke: style?.marqueeStroke ?? colour,
    marqueeWidthPx: style?.marqueeWidthPx ?? 2,
    marqueeDashPx: style?.marqueeDashPx ?? [6, 4],
    marqueeSelectsWhileDragging: style?.marqueeSelectsWhileDragging ?? false,
  };
}

/** The four corners of a bounds, named for the resize gesture and the draw to agree. */
export type HandleCorner = "nw" | "ne" | "sw" | "se";

const EMPTY = NO_AREA;

/** The union of positive-area rects, or a zero-size rect when empty. */
export function unionPainted(rects: readonly Rect[]): Rect {
  let union: Rect | undefined;
  for (const rect of rects) {
    if (!(rect.width > 0 && rect.height > 0)) continue;
    union = union === undefined ? rect : unionRect(union, rect);
  }
  return union ?? EMPTY;
}

/** A composed overlay and the world areas it covers. */
export interface ComposedOverlay<T extends CanvasElement> {
  readonly renderer: CanvasRenderer<T>;
  current(): Rect | undefined;
  painted(): Rect | undefined;
}

/** Wraps the host renderer with selection outline and active tool overlays. */
export function composeRenderer<T extends CanvasElement>(
  host: CanvasRenderer<T>,
  view: () => ToolView<T>,
  tool: () => CanvasTool<T> | undefined,
  selectionStyle: CanvasSelectionStyle = {},
): ComposedOverlay<T> {
  const style = resolveSelectionStyle(selectionStyle);
  let painted: Rect | undefined = EMPTY;

  const hostArea = (): Rect | undefined => {
    if (host.drawOverlay === undefined) return EMPTY;
    return host.overlayBounds?.();
  };

  const selectionArea = (current: ToolView<T>): Rect => {
    if (!(current.camera.scale > 0) || !Number.isFinite(current.camera.scale)) return EMPTY;
    const boxes: Rect[] = [];
    for (const id of current.selection.ids()) {
      const element = current.document.get(id);
      if (element !== undefined) boxes.push(element.bounds);
    }
    const ids = current.selection.ids();
    if (ids.length === 1 && current.rotation !== undefined && boxes[0] !== undefined) {
      const handle = rotateHandlePoint(boxes[0], current.camera.scale);
      const radius = (ROTATE_HANDLE_RADIUS_PX + HANDLE_BORDER_PX) / current.camera.scale;
      boxes.push({ x: handle.x - radius, y: handle.y - radius, width: radius * 2, height: radius * 2 });
    }
    const union = unionPainted(boxes);
    if (union.width === 0) return EMPTY;
    const reach =
      Math.max(style.outlineInsetPx + style.outlineWidthPx / 2, style.handleSizePx / 2 + HANDLE_BORDER_PX) /
      current.camera.scale;
    return {
      x: union.x - reach,
      y: union.y - reach,
      width: union.width + reach * 2,
      height: union.height + reach * 2,
    };
  };

  const toolArea = (current: ToolView<T>): Rect | undefined => {
    const active = tool();
    if (active?.drawOverlay === undefined) return EMPTY;
    if (active.overlayBounds === undefined) return undefined;
    return active.overlayBounds(current);
  };

  const current = (): Rect | undefined => {
    const now = view();
    const parts = [hostArea(), selectionArea(now), toolArea(now)];
    if (parts.some((part) => part === undefined)) return undefined;
    return unionPainted(parts as Rect[]);
  };

  const renderer: CanvasRenderer<T> = {
    draw(ctx, element, camera) {
      host.draw(ctx, element, camera);
    },

    drawOverlay(ctx: CanvasRenderingContext2D, camera: Camera): void {
      const now = view();
      ctx.save();
      resetShadow(ctx);
      try {
        host.drawOverlay?.(ctx, camera);
      } finally {
        ctx.restore();
      }
      ctx.save();
      resetShadow(ctx);
      try {
        drawSelection(ctx, camera, now, style);
      } finally {
        ctx.restore();
      }
      const active = tool();
      if (active?.drawOverlay !== undefined) {
        ctx.save();
        resetShadow(ctx);
        try {
          active.drawOverlay(ctx, camera, now);
        } finally {
          ctx.restore();
        }
      }
    },

    overlayBounds(): Rect | undefined {
      const now = current();
      const claimed = now === undefined || painted === undefined ? undefined : unionPainted([painted, now]);
      painted = now;
      return claimed;
    },
  };

  return {
    renderer,
    current,
    painted: () => painted,
  };
}

function resetShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = "transparent";
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.shadowBlur = 0;
}

/** Strokes an outline round each selected element, and a lone selection's handles. Works in world units, like every overlay. */
function drawSelection<T extends CanvasElement>(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  view: ToolView<T>,
  style: ResolvedSelectionStyle,
): void {
  const ids = view.selection.ids();
  if (ids.length === 0) return;
  const scale = camera.scale;
  const inset = style.outlineInsetPx / scale;
  ctx.strokeStyle = style.colour;
  ctx.lineWidth = style.outlineWidthPx / scale;
  ctx.setLineDash(style.outlineDashPx.map((step) => step / scale));
  for (const id of ids) {
    const element = view.document.get(id);
    if (element === undefined || view.traits(element).outlined === false) continue;
    const { x, y, width, height } = element.bounds;
    ctx.strokeRect(x - inset, y - inset, width + inset * 2, height + inset * 2);
  }
  const target = handleTarget(view);
  if (target?.kind === "selection") {
    ctx.setLineDash([]);
    ctx.strokeRect(target.box.x, target.box.y, target.box.width, target.box.height);
  }
  if (target !== undefined) drawHandles(ctx, scale, handlePoints(target, scale).map(([, point]) => point), style);
  if (ids.length !== 1) return;
  const first = ids[0];
  const only = first === undefined ? undefined : view.document.get(first);
  if (only === undefined || view.traits(only).locked) return;
  if (view.rotation?.canRotate(only) === true) drawRotateHandle(ctx, scale, only.bounds, style);
}

function drawRotateHandle(ctx: CanvasRenderingContext2D, scale: number, bounds: Rect, style: ResolvedSelectionStyle): void {
  const handle = rotateHandlePoint(bounds, scale);
  const radius = ROTATE_HANDLE_RADIUS_PX / scale;
  ctx.setLineDash([]);
  ctx.strokeStyle = style.handleStroke;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  if (style.rotateHandleStem) {
    ctx.beginPath();
    ctx.moveTo(handle.x, bounds.y);
    ctx.lineTo(handle.x, handle.y + radius);
    ctx.stroke();
  }
  ctx.fillStyle = style.rotateHandleFill;
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawHandles(
  ctx: CanvasRenderingContext2D,
  scale: number,
  points: readonly Point[],
  style: ResolvedSelectionStyle,
): void {
  const size = style.handleSizePx / scale;
  const half = size / 2;
  ctx.setLineDash([]);
  ctx.fillStyle = style.handleFill;
  ctx.strokeStyle = style.handleStroke;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  for (const anchor of points) {
    if (style.handleShape === "circle") {
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, half, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      continue;
    }
    const x = anchor.x - half;
    const y = anchor.y - half;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);
  }
}
