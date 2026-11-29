// The connector tool: a drag from one element to another joins them with a connector.
//
// The press must land on an element the session says is linkable, and the release on another one.
// A connector is created straight, with an arrow at its end, and it is selected at once. The tool
// stays active afterwards, like text and sticky, so a user can draw several in a row.
//
// Two boxes are refused without a connector: the same element twice, and boxes whose route is
// undefined. That covers overlapping boxes and a box nested inside another (see connector.ts), and
// a connector between them would have no line to draw. A release on empty canvas, or on an element
// that is not linkable, creates nothing and leaves no half-made connector behind.
//
// Routing and arrows are not chosen here. The host changes them on the selected connector, and
// the session's derived connector view recomputes its bounds.
//
// @experimental — the stroke width and the default routing are the spec's first values.

import type { Point, Rect } from "@ui-kit/core";
import { connectorBounds, connectorRoute, exitPoint } from "../connector";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA } from "../geometry";
import type { CanvasTool, ToolContext, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** The stroke width of a connector this tool creates, in world units. */
export const CONNECTOR_STROKE_WIDTH = 2;

/** The gesture in progress: the element the press landed on, and the pointer's latest world position. */
interface Gesture {
  readonly sourceId: string;
  current: Point;
}

/**
 * The preview line, from the source box's boundary to the pointer.
 *
 * `undefined` when there is no gesture, or when the source element has gone. The overlay and its
 * area both read it, so they always agree on what is painted.
 */
function previewOf<T extends CanvasElement>(gesture: Gesture | undefined, view: ToolView<T>): readonly [Point, Point] | undefined {
  if (gesture === undefined) return undefined;
  const source = view.document.get(gesture.sourceId);
  if (source === undefined) return undefined;
  return [exitPoint(source.bounds, gesture.current), gesture.current];
}

/** Creates the connector tool. It has no shortcut of its own here: the default set binds it to `c`. */
export function connectorTool<T extends CanvasElement>(): CanvasTool<T> {
  let gesture: Gesture | undefined;

  /**
   * The element under a screen point, if the session says it can be a connector endpoint.
   *
   * Only the topmost element counts, which is the one a user sees. A linkable element hidden under
   * a non-linkable one is not offered.
   */
  const linkableAt = (ctx: ToolContext<T>, screen: Point): T | undefined => {
    const hit = ctx.engine.hitTargetAt(screen);
    if (hit === undefined) return undefined;
    const element = ctx.document.get(hit.key);
    if (element === undefined || !ctx.traits(element).linkable) return undefined;
    return element;
  };

  return {
    id: "connector",
    label: "Connector",
    cursor: "crosshair",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      const source = linkableAt(ctx, event.screen);
      if (source === undefined) return;
      gesture = { sourceId: source.id, current: event.world };
    },

    onPointerMove(_ctx, event): void {
      if (gesture !== undefined) gesture.current = event.world;
    },

    onPointerUp(ctx, event): void {
      const started = gesture;
      gesture = undefined;
      if (started === undefined) return;
      const source = ctx.document.get(started.sourceId);
      const target = linkableAt(ctx, event.screen);
      if (source === undefined || target === undefined || target.id === source.id) return;
      // The straight route is undefined exactly when the boxes overlap or one sits inside the other,
      // so this one check covers both refusals.
      const route = connectorRoute("straight", source.bounds, target.bounds);
      if (route === undefined) return;
      const id = ctx.create({
        kind: "connector",
        fromId: source.id,
        toId: target.id,
        routing: "straight",
        arrow: "end",
        strokeWidth: CONNECTOR_STROKE_WIDTH,
        bounds: connectorBounds(route, CONNECTOR_STROKE_WIDTH),
      });
      ctx.select([id], "replace");
    },

    cancel(): boolean {
      const was = gesture !== undefined;
      gesture = undefined;
      return was;
    },

    deactivate(): void {
      gesture = undefined;
    },

    drawOverlay(ctx: CanvasRenderingContext2D, _camera, view: ToolView<T>): void {
      const line = previewOf(gesture, view);
      if (line === undefined) return;
      const [start, end] = line;
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = CONNECTOR_STROKE_WIDTH;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    },

    overlayBounds(view: ToolView<T>): Rect | undefined {
      const line = previewOf(gesture, view);
      if (line === undefined) return NO_AREA;
      // The same box a connector would get, so the preview and the element cover the same area.
      return connectorBounds(line, CONNECTOR_STROKE_WIDTH);
    },
  };
}
