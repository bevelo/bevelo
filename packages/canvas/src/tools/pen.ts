// The pen tool: collects a freehand stroke and commits it as one ink element.
//
// Points are kept in world units, because that is what an ink element stores (the codec in
// draw.ts is world-unit too). The element's `bounds` come from `strokeBounds`, which is the one
// function that knows a stroke's painted extent, so a single-point click still has a positive box
// and is hit-testable.
//
// The preview is the stroke so far, painted in the selection blue. Its overlay area is the stroke's
// own bounds, so the engine repaints only what the pen touched.
//
// @experimental — the stroke width is fixed here; a host that wants a width picker supplies its
// own shape builder, not a different tool.

import type { Rect } from "@ui-kit/core";
import { strokeBounds } from "../draw";
import type { InkPoint } from "../draw";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA } from "../geometry";
import type { CanvasTool } from "../tool";
import type { CanvasElement } from "../types";

/** The world width of a pen stroke. Fixed, so every pen element paints at one width. */
export const PEN_STROKE_WIDTH = 4;

/** Creates a pen tool. Each session gets its own, so an in-progress stroke is never shared. */
export function penTool<T extends CanvasElement>(): CanvasTool<T> {
  // The stroke in progress, or `undefined` when no stroke is being drawn.
  let points: InkPoint[] | undefined;

  return {
    id: "pen",
    label: "Pen",
    cursor: "crosshair",

    onPointerDown(_ctx, event): void {
      if (event.button !== 0) return;
      points = [{ x: event.world.x, y: event.world.y }];
    },

    onPointerMove(_ctx, event): void {
      if (points === undefined) return;
      points.push({ x: event.world.x, y: event.world.y });
    },

    onPointerUp(ctx, event): void {
      if (points === undefined) return;
      const last = points[points.length - 1];
      const stroke = points;
      points = undefined;
      // The release point is part of the stroke even when the pointer did not move after the last
      // sample. A click that never moved has one point and one sample: no duplicate.
      if (last === undefined || last.x !== event.world.x || last.y !== event.world.y) {
        stroke.push({ x: event.world.x, y: event.world.y });
      }
      ctx.create({
        kind: "ink",
        points: stroke,
        strokeWidth: PEN_STROKE_WIDTH,
        bounds: strokeBounds(stroke, PEN_STROKE_WIDTH),
      });
    },

    cancel(): boolean {
      const was = points !== undefined;
      points = undefined;
      return was;
    },

    deactivate(): void {
      points = undefined;
    },

    drawOverlay(ctx: CanvasRenderingContext2D): void {
      if (points === undefined || points.length === 0) return;
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = PEN_STROKE_WIDTH;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      const [first, ...rest] = points;
      if (first === undefined) return;
      // A lineTo to the first point after the moveTo makes a one-point stroke paint a dot: a path
      // with no segment paints nothing, even with round caps.
      ctx.moveTo(first.x, first.y);
      ctx.lineTo(first.x, first.y);
      for (const point of rest) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    },

    overlayBounds(): Rect | undefined {
      if (points === undefined || points.length === 0) return NO_AREA;
      return strokeBounds(points, PEN_STROKE_WIDTH);
    },
  };
}
