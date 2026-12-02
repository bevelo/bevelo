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
// While the pointer is over or near a linkable element other than the source, the end snaps to that
// element's nearest port (a corner or an edge midpoint, `nearestPort`) within a screen-pixel
// threshold. The overlay marks every port of that element and fills the one the end snapped to, and
// the preview line runs to it. A release then joins the element under the snap, stores the port as
// `toAnchor`, and routes the stored box from it. A release nearer the element's centre than any port
// snaps to nothing and leaves the end unset, as before.
//
// Routing and arrows are not chosen here. The host changes them on the selected connector, and
// the session's derived connector view recomputes its bounds.
//
// @experimental — the stroke width and the default routing are the spec's first values.

import type { Point, Rect } from "@bevelo/core";
import { anchorPoint, CONNECTOR_PORTS, connectorBounds, connectorRoute, exitPoint, nearestPort } from "../connector";
import type { ConnectorPort } from "../connector";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA } from "../geometry";
import type { CanvasTool, ToolContext, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** The stroke width of a connector this tool creates, in world units. */
export const CONNECTOR_STROKE_WIDTH = 2;

/** How near a port the pointer must come for the end to snap to it, in screen pixels. */
export const CONNECTOR_PORT_SNAP_PX = 10;

/** The radius of a port marker in the overlay, in screen pixels. */
const PORT_MARKER_PX = 4;

/** The element an end would join, and the port it snapped to there, if any. */
interface Hover {
  readonly targetId: string;
  readonly port: ConnectorPort | undefined;
}

/** The gesture in progress: the element the press landed on, the pointer's latest world position, and the hover. */
interface Gesture {
  readonly sourceId: string;
  current: Point;
  hover: Hover | undefined;
}

/**
 * The preview line, from the source box's boundary to the snapped port or the pointer.
 *
 * `undefined` when there is no gesture, or when the source element has gone. The overlay and its
 * area both read it, so they always agree on what is painted.
 */
function previewOf<T extends CanvasElement>(gesture: Gesture | undefined, view: ToolView<T>): readonly [Point, Point] | undefined {
  if (gesture === undefined) return undefined;
  const source = view.document.get(gesture.sourceId);
  if (source === undefined) return undefined;
  const end = snappedPoint(gesture, view) ?? gesture.current;
  return [exitPoint(source.bounds, end), end];
}

/** The world point of the port the gesture snapped to, if it snapped and the target is still there. */
function snappedPoint<T extends CanvasElement>(gesture: Gesture, view: ToolView<T>): Point | undefined {
  const hover = gesture.hover;
  if (hover?.port === undefined) return undefined;
  const target = view.document.get(hover.targetId);
  return target === undefined ? undefined : anchorPoint(target.bounds, hover.port);
}

/** The box of the hovered element's port markers, grown by the marker radius, or `undefined` with no hover. */
function markersBox<T extends CanvasElement>(gesture: Gesture | undefined, view: ToolView<T>): Rect | undefined {
  if (gesture?.hover === undefined) return undefined;
  const target = view.document.get(gesture.hover.targetId);
  if (target === undefined) return undefined;
  const reach = (PORT_MARKER_PX + 1) / view.camera.scale;
  const b = target.bounds;
  return { x: b.x - reach, y: b.y - reach, width: b.width + reach * 2, height: b.height + reach * 2 };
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

  /**
   * The element an end at this pointer would join, and the port it snaps to.
   *
   * The topmost linkable element under the pointer comes first. When there is none, a linkable element
   * whose port lies within the threshold still counts, so an end can snap to an edge from just
   * outside it; among those, the topmost wins. The source is never a target.
   */
  const hoverAt = (ctx: ToolContext<T>, sourceId: string, screen: Point, world: Point): Hover | undefined => {
    const threshold = CONNECTOR_PORT_SNAP_PX / ctx.camera.scale;
    const under = linkableAt(ctx, screen);
    if (under !== undefined && under.id !== sourceId) {
      return { targetId: under.id, port: nearestPort(under.bounds, world, threshold)?.anchor };
    }
    if (under !== undefined) return undefined;
    const near = ctx.document.list({ x: world.x - threshold, y: world.y - threshold, width: threshold * 2, height: threshold * 2 });
    for (let index = near.length - 1; index >= 0; index -= 1) {
      const element = near[index]!;
      if (element.id === sourceId || !ctx.traits(element).linkable) continue;
      const port = nearestPort(element.bounds, world, threshold);
      if (port !== undefined) return { targetId: element.id, port: port.anchor };
    }
    return undefined;
  };

  return {
    id: "connector",
    label: "Connector",
    cursor: "crosshair",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      const source = linkableAt(ctx, event.screen);
      if (source === undefined) return;
      gesture = { sourceId: source.id, current: event.world, hover: undefined };
    },

    onPointerMove(ctx, event): void {
      if (gesture === undefined) return;
      gesture.current = event.world;
      gesture.hover = hoverAt(ctx, gesture.sourceId, event.screen, event.world);
    },

    onPointerUp(ctx, event): void {
      const started = gesture;
      gesture = undefined;
      if (started === undefined) return;
      const source = ctx.document.get(started.sourceId);
      const hover = hoverAt(ctx, started.sourceId, event.screen, event.world);
      const target = hover === undefined ? undefined : ctx.document.get(hover.targetId);
      if (source === undefined || target === undefined || target.id === source.id) return;
      const toAnchor = hover?.port;
      // The straight route is undefined exactly when the boxes overlap or one sits inside the other,
      // so this one check covers both refusals.
      const route = connectorRoute("straight", source.bounds, target.bounds, toAnchor === undefined ? undefined : { to: toAnchor });
      if (route === undefined) return;
      const id = ctx.create({
        kind: "connector",
        fromId: source.id,
        toId: target.id,
        routing: "straight",
        arrow: "end",
        strokeWidth: CONNECTOR_STROKE_WIDTH,
        bounds: connectorBounds(route, CONNECTOR_STROKE_WIDTH),
        ...(toAnchor === undefined ? {} : { toAnchor }),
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

    drawOverlay(ctx: CanvasRenderingContext2D, camera, view: ToolView<T>): void {
      const line = previewOf(gesture, view);
      if (line === undefined) return;
      const hover = gesture?.hover;
      const target = hover === undefined ? undefined : view.document.get(hover.targetId);
      if (hover !== undefined && target !== undefined) {
        // Every port of the element the end would join; the snapped one is filled.
        const radius = PORT_MARKER_PX / camera.scale;
        ctx.lineWidth = 1.5 / camera.scale;
        ctx.setLineDash([]);
        for (const port of CONNECTOR_PORTS) {
          const at = anchorPoint(target.bounds, port);
          ctx.beginPath();
          ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = port === hover.port ? SELECTION_COLOUR : "#ffffff";
          ctx.strokeStyle = SELECTION_COLOUR;
          ctx.fill();
          ctx.stroke();
        }
      }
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
      const lineBox = connectorBounds(line, CONNECTOR_STROKE_WIDTH);
      const markers = markersBox(gesture, view);
      if (markers === undefined) return lineBox;
      const left = Math.min(lineBox.x, markers.x);
      const top = Math.min(lineBox.y, markers.y);
      const right = Math.max(lineBox.x + lineBox.width, markers.x + markers.width);
      const bottom = Math.max(lineBox.y + lineBox.height, markers.y + markers.height);
      return { x: left, y: top, width: right - left, height: bottom - top };
    },
  };
}
