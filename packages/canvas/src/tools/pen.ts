// The pen tool: collects a freehand stroke and commits it as one ink element.
//
// Points are kept in world units, because that is what an ink element stores (the codec in
// draw.ts is world-unit too). The element's `bounds` come from `strokeBounds`, which is the one
// function that knows a stroke's painted extent, so a single-point click still has a positive box
// and is hit-testable.
//
// Each sample carries a pressure. A pen's own pressure is used as it comes; a mouse reports a flat
// 0.5 while pressed, so for it (and for a host that passes no pressure) the pressure is simulated
// from speed: a fast movement thins the line and a slow one fills it out, eased so one jumpy sample
// does not pinch the stroke. A stroke whose pressure ends up the same on every sample is committed
// without it, so a tap or a flat pen stroke stays the plain one-width stroke it always was. The
// committed points carry pressure exactly when the stroke is drawn as an outline, and its bounds
// are the outline's.
//
// The preview is the stroke so far, painted in the selection blue the same way the element will
// be. Its overlay area is the stroke's own bounds, so the engine repaints only what the pen touched.
//
// The stroke width is fixed here; a host that wants a width picker supplies its own shape builder,
// not a different tool.
//
// @experimental — may change in any minor release.

import type { Rect } from "../surface";
import { drawStroke, pressureVaries, strokeBounds } from "../draw";
import type { InkPoint } from "../draw";
import { DEFAULT_PRESSURE } from "../ink-outline";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA } from "../geometry";
import type { CanvasPointerEvent, CanvasTool } from "../tool";
import type { CanvasElement } from "../types";

/** The world width of a pen stroke at pressure 0.5. Fixed, so every pen element paints at one nominal width. */
export const PEN_STROKE_WIDTH = 4;

/** The screen distance between two samples at which a simulated pressure reaches its lightest. */
export const PEN_FAST_PX = 40;

/** The simulated pressure range: the lightest a fast stroke gets and the firmest a slow one does. */
const SIMULATED_MIN = 0.15;
const SIMULATED_MAX = 0.85;

/** How far a simulated pressure moves towards its speed's value per sample, 0..1. */
const SIMULATED_EASE = 0.4;

/**
 * Whether a press reports a pressure worth using. A pen always does. A mouse never does: its 0.5 is
 * a constant. Anything else (touch, or a host that names no type) counts when it is a reading that is
 * not the constant: above 0 and not exactly 0.5.
 */
export function hasRealPressure(event: Pick<CanvasPointerEvent, "pressure" | "pointerType">): boolean {
  const pressure = event.pressure;
  if (pressure === undefined || !Number.isFinite(pressure)) return false;
  if (event.pointerType === "pen") return true;
  if (event.pointerType === "mouse") return false;
  return pressure > 0 && pressure !== 0.5;
}

/** The pressure a speed stands for: firm when still, light at {@link PEN_FAST_PX} and beyond. */
export function pressureForSpeed(distancePx: number): number {
  const speed = Number.isFinite(distancePx) ? Math.min(1, Math.max(0, distancePx / PEN_FAST_PX)) : 1;
  return SIMULATED_MAX - (SIMULATED_MAX - SIMULATED_MIN) * speed;
}

/** The stroke as it is committed and previewed: pressure dropped when it does not vary. */
function committed(points: readonly InkPoint[]): InkPoint[] {
  if (pressureVaries(points)) return [...points];
  return points.map((point) => ({ x: point.x, y: point.y }));
}

/** Whether a committed stroke is drawn as an outline: its points carry pressure. */
function outlined(points: readonly InkPoint[]): boolean {
  return points[0]?.pressure !== undefined;
}

/** Creates a pen tool. Each session gets its own, so an in-progress stroke is never shared. */
export function penTool<T extends CanvasElement>(): CanvasTool<T> {
  // The stroke in progress, or `undefined` when no stroke is being drawn.
  let points: InkPoint[] | undefined;
  // How this stroke's pressure is read, the last screen position and the last pressure.
  let real = false;
  let lastScreen = { x: 0, y: 0 };
  let pressure = DEFAULT_PRESSURE;
  let cachedLen = -1;
  let cachedStroke: InkPoint[] | undefined;
  let cachedOutlined = false;
  let cachedBounds: Rect | undefined;

  const invalidateCache = (): void => {
    cachedLen = -1;
    cachedStroke = undefined;
    cachedBounds = undefined;
  };

  const snapshot = (samples: readonly InkPoint[]): { readonly stroke: InkPoint[]; readonly isOutlined: boolean; readonly bounds: Rect } => {
    if (cachedLen === samples.length && cachedStroke !== undefined && cachedBounds !== undefined) {
      return { stroke: cachedStroke, isOutlined: cachedOutlined, bounds: cachedBounds };
    }
    const stroke = committed(samples);
    const isOutlined = outlined(stroke);
    const bounds = strokeBounds(stroke, PEN_STROKE_WIDTH, isOutlined);
    cachedLen = samples.length;
    cachedStroke = stroke;
    cachedOutlined = isOutlined;
    cachedBounds = bounds;
    return { stroke, isOutlined, bounds };
  };

  /** The pressure of the next sample, from the event's own reading or from the speed since the last one. */
  const pressureAt = (event: CanvasPointerEvent): number => {
    if (real) {
      // A pen lifting off reports 0 on its release: the stroke ends at the pressure it had.
      const reading = event.pressure ?? 0;
      if (Number.isFinite(reading) && reading > 0) pressure = Math.min(1, reading);
    } else {
      const distance = Math.hypot(event.screen.x - lastScreen.x, event.screen.y - lastScreen.y);
      pressure += (pressureForSpeed(distance) - pressure) * SIMULATED_EASE;
    }
    lastScreen = { x: event.screen.x, y: event.screen.y };
    return pressure;
  };

  return {
    id: "pen",
    label: "Pen",
    cursor: "crosshair",

    onPointerDown(_ctx, event): void {
      if (event.button !== 0) return;
      invalidateCache();
      real = hasRealPressure(event);
      lastScreen = { x: event.screen.x, y: event.screen.y };
      pressure = real ? Math.min(1, event.pressure ?? DEFAULT_PRESSURE) : DEFAULT_PRESSURE;
      points = [{ x: event.world.x, y: event.world.y, pressure }];
    },

    onPointerMove(_ctx, event): void {
      if (points === undefined) return;
      points.push({ x: event.world.x, y: event.world.y, pressure: pressureAt(event) });
    },

    onPointerUp(ctx, event): void {
      if (points === undefined) return;
      const last = points[points.length - 1];
      const samples = points;
      points = undefined;
      // The release point is part of the stroke even when the pointer did not move after the last
      // sample. A click that never moved has one point and one sample: no duplicate.
      if (last === undefined || last.x !== event.world.x || last.y !== event.world.y) {
        samples.push({ x: event.world.x, y: event.world.y, pressure: pressureAt(event) });
      }
      const { stroke, bounds } = snapshot(samples);
      invalidateCache();
      ctx.create({
        kind: "ink",
        points: stroke,
        strokeWidth: PEN_STROKE_WIDTH,
        bounds,
      });
    },

    cancel(): boolean {
      const was = points !== undefined;
      points = undefined;
      invalidateCache();
      return was;
    },

    deactivate(): void {
      points = undefined;
      invalidateCache();
    },

    drawOverlay(ctx: CanvasRenderingContext2D): void {
      if (points === undefined || points.length === 0) return;
      const { stroke, isOutlined } = snapshot(points);
      drawStroke(ctx, stroke, { stroke: SELECTION_COLOUR, strokeWidth: PEN_STROKE_WIDTH, outline: isOutlined });
    },

    overlayBounds(): Rect | undefined {
      if (points === undefined || points.length === 0) return NO_AREA;
      return snapshot(points).bounds;
    },
  };
}
