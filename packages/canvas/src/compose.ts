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
): ComposedOverlay<T> {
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
      Math.max(OUTLINE_INSET + OUTLINE_HALF_WIDTH, HANDLE_SIZE_PX / 2 + HANDLE_BORDER_PX) /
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
        drawSelection(ctx, camera, now);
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

/** Strokes a dashed outline round each selected element, and a lone selection's corner handles. Works in world units, like every overlay. */
function drawSelection<T extends CanvasElement>(ctx: CanvasRenderingContext2D, camera: Camera, view: ToolView<T>): void {
  const ids = view.selection.ids();
  if (ids.length === 0) return;
  const scale = camera.scale;
  const inset = OUTLINE_INSET / scale;
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (OUTLINE_HALF_WIDTH * 2) / scale;
  ctx.setLineDash([6 / scale, 4 / scale]);
  for (const id of ids) {
    const element = view.document.get(id);
    if (element === undefined) continue;
    const { x, y, width, height } = element.bounds;
    ctx.strokeRect(x - inset, y - inset, width + inset * 2, height + inset * 2);
  }
  const target = handleTarget(view);
  if (target?.kind === "selection") {
    ctx.setLineDash([]);
    ctx.strokeRect(target.box.x, target.box.y, target.box.width, target.box.height);
  }
  if (target !== undefined) drawHandles(ctx, scale, handlePoints(target, scale).map(([, point]) => point));
  if (ids.length !== 1) return;
  const first = ids[0];
  const only = first === undefined ? undefined : view.document.get(first);
  if (only === undefined || view.traits(only).locked) return;
  if (view.rotation?.canRotate(only) === true) drawRotateHandle(ctx, scale, only.bounds);
}

function drawRotateHandle(ctx: CanvasRenderingContext2D, scale: number, bounds: Rect): void {
  const handle = rotateHandlePoint(bounds, scale);
  const radius = ROTATE_HANDLE_RADIUS_PX / scale;
  ctx.setLineDash([]);
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  ctx.beginPath();
  ctx.moveTo(handle.x, bounds.y);
  ctx.lineTo(handle.x, handle.y + radius);
  ctx.stroke();
  ctx.fillStyle = HANDLE_FILL;
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawHandles(ctx: CanvasRenderingContext2D, scale: number, points: readonly Point[]): void {
  const size = HANDLE_SIZE_PX / scale;
  const half = size / 2;
  ctx.setLineDash([]);
  ctx.fillStyle = HANDLE_FILL;
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  for (const anchor of points) {
    const x = anchor.x - half;
    const y = anchor.y - half;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);
  }
}
