// The rectangle, ellipse and line tools: one drag, one shape, sharing one state machine.
//
// A press records where the drag started; the release decides whether it made a shape. The drag
// must move far enough to be a shape at all, and that test is screen-based (3 CSS pixels), so a
// drag that is short in world units when zoomed out still counts as the same gesture a user made.
//
// The threshold differs by kind, and the difference is a decision the spec leaves to the product
// owner and this file implements as written:
//
// - rect and ellipse need the drag to move at least 3 px on **both** axes. A straight horizontal
//   or vertical drag does not create a shape. That is a visible change from a plain
//   two-point drag, and it is listed in the spec as needing product confirmation.
// - line needs the straight distance to reach 3 px. A horizontal or vertical drag does make a
//   line, because a line's stroke gives its box positive area.
//
// `bounds` covers the painted pixels: for rect and ellipse that is the geometric box outset by half
// the stroke width, and for a line it is `strokeBounds`. The session checks the host's element
// against these numbers, so they must be exact.
//
// @experimental — the thresholds are the spec's first reading and may be reversed by product.

import { strokeBounds } from "../draw";
import type { Point, Rect } from "@bevelo/core";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA, boxBetween, outset } from "../geometry";
import type { CanvasPointerEvent, CanvasTool, ToolIntent, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** The stroke width of a rect, ellipse or line, in world units. */
export const SHAPE_STROKE_WIDTH = 2;

/** The smallest drag, in CSS pixels, that makes a shape. */
export const SHAPE_THRESHOLD_PX = 3;

export type ShapeKind = "rect" | "ellipse" | "line";

/** Whether a release at `end` completes a shape begun at `start`, both in CSS pixels. */
function completes(kind: ShapeKind, start: Point, end: Point): boolean {
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (kind === "line") return Math.hypot(dx, dy) >= SHAPE_THRESHOLD_PX;
  // Per axis, not by distance: both axes must clear the threshold.
  return dx >= SHAPE_THRESHOLD_PX && dy >= SHAPE_THRESHOLD_PX;
}

/** The intent for a shape spanning two world points. */
function intentFor(kind: ShapeKind, start: Point, end: Point): ToolIntent {
  if (kind === "line") {
    return {
      kind: "line",
      from: start,
      to: end,
      strokeWidth: SHAPE_STROKE_WIDTH,
      bounds: strokeBounds([start, end], SHAPE_STROKE_WIDTH),
    };
  }
  const box = boxBetween(start, end);
  return {
    kind,
    box,
    strokeWidth: SHAPE_STROKE_WIDTH,
    bounds: outset(box, SHAPE_STROKE_WIDTH / 2),
  };
}

/** Builds a rect, ellipse or line tool. The three share everything except the intent and the preview. */
function shapeTool<T extends CanvasElement>(kind: ShapeKind, id: string, label: string): CanvasTool<T> {
  // The press and the latest pointer position, in both coordinate spaces. Null when no drag is on.
  let gesture: { readonly down: CanvasPointerEvent; current: CanvasPointerEvent } | undefined;

  return {
    id,
    label,
    cursor: "crosshair",

    onPointerDown(_ctx, event): void {
      if (event.button !== 0) return;
      gesture = { down: event, current: event };
    },

    onPointerMove(_ctx, event): void {
      if (gesture !== undefined) gesture.current = event;
    },

    onPointerUp(ctx, event): void {
      if (gesture === undefined) return;
      const started = gesture.down;
      gesture = undefined;
      if (!completes(kind, started.screen, event.screen)) return;
      ctx.create(intentFor(kind, started.world, event.world));
    },

    cancel(): boolean {
      const was = gesture !== undefined;
      gesture = undefined;
      return was;
    },

    deactivate(): void {
      gesture = undefined;
    },

    drawOverlay(ctx: CanvasRenderingContext2D): void {
      if (gesture === undefined) return;
      const start = gesture.down.world;
      const end = gesture.current.world;
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = SHAPE_STROKE_WIDTH;
      ctx.setLineDash([]);
      ctx.beginPath();
      if (kind === "line") {
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        return;
      }
      const box = boxBetween(start, end);
      if (kind === "rect") {
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        return;
      }
      // The inscribed ellipse: centred on the box, radii of half its sides.
      ctx.ellipse(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, box.height / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    },

    overlayBounds(_view: ToolView<T>): Rect | undefined {
      if (gesture === undefined) return NO_AREA;
      const start = gesture.down.world;
      const end = gesture.current.world;
      // The preview is the box, widened by half a stroke. The stroke is world-unit (lineWidth is
      // SHAPE_STROKE_WIDTH under the camera transform, unlike select's screen-constant outline), so
      // the margin is not divided by the scale. Where it painted last frame is the composer's
      // job: its overlayBounds unions the painted area, in one place, for every layer.
      return outset(boxBetween(start, end), SHAPE_STROKE_WIDTH / 2);
    },
  };
}

/** Creates a rectangle tool. */
export function rectTool<T extends CanvasElement>(): CanvasTool<T> {
  return shapeTool<T>("rect", "rect", "Rectangle");
}

/** Creates an ellipse tool. */
export function ellipseTool<T extends CanvasElement>(): CanvasTool<T> {
  return shapeTool<T>("ellipse", "ellipse", "Ellipse");
}

/** Creates a line tool. */
export function lineTool<T extends CanvasElement>(): CanvasTool<T> {
  return shapeTool<T>("line", "line", "Line");
}
