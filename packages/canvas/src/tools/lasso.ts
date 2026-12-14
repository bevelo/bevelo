// The lasso tool: draw a free shape round elements to select them.
//
// An element is taken when its box's centre is inside the drawn path (even-odd rule on the closed
// polygon). As with the marquee, a group member stands for its outermost group unless Ctrl/Cmd is
// held, and Shift adds to the selection instead of replacing it. A path with fewer than three points
// selects nothing; a press with no movement clears the selection.
//
// @experimental — may change in any minor release.

import type { Point, Rect } from "../surface";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA } from "../geometry";
import type { CanvasTool, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** A new point is kept only this far, in screen pixels, from the last one. */
const LASSO_STEP_PX = 3;

/** Whether `point` is inside the closed polygon `path` (even-odd). */
export function insidePolygon(point: Point, path: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = path.length - 1; index < path.length; previous = index, index += 1) {
    const a = path[index]!;
    const b = path[previous]!;
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function boundsOf(path: readonly Point[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < path.length; i += 1) {
    const p = path[i]!;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Creates a lasso tool. Not in the default list: a host registers it. */
export function lassoTool<T extends CanvasElement>(): CanvasTool<T> {
  let path: Point[] | undefined;
  let lastScreen: Point | undefined;
  return {
    id: "lasso",
    label: "Lasso",
    cursor: "crosshair",
    onPointerDown(_ctx, event): void {
      if (event.button !== 0) return;
      path = [event.world];
      lastScreen = event.screen;
    },
    onPointerMove(_ctx, event): void {
      if (path === undefined || lastScreen === undefined) return;
      if (Math.hypot(event.screen.x - lastScreen.x, event.screen.y - lastScreen.y) < LASSO_STEP_PX) return;
      path.push(event.world);
      lastScreen = event.screen;
    },
    onPointerUp(ctx, event): void {
      if (path === undefined) return;
      const shape = path;
      path = undefined;
      lastScreen = undefined;
      if (shape.length < 3) {
        if (!event.shiftKey) ctx.select([], "replace");
        return;
      }
      const deep = event.ctrlKey || event.metaKey;
      const found = ctx.document
        .list(boundsOf(shape))
        .filter((element) => ctx.structure.containerOf(element.id) !== "group")
        .filter((element) =>
          insidePolygon({ x: element.bounds.x + element.bounds.width / 2, y: element.bounds.y + element.bounds.height / 2 }, shape),
        )
        .map((element) => (deep ? element.id : ctx.structure.selectionRoot(element.id)));
      const ids = [...new Set(found)];
      if (event.shiftKey) ctx.select([...ctx.selection.ids(), ...ids], "replace");
      else ctx.select(ids, "replace");
    },
    cancel(): boolean {
      const was = path !== undefined;
      path = undefined;
      lastScreen = undefined;
      return was;
    },
    deactivate(): void {
      path = undefined;
      lastScreen = undefined;
    },
    drawOverlay(ctx: CanvasRenderingContext2D, camera): void {
      if (path === undefined || path.length < 2) return;
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = 1.5 / camera.scale;
      ctx.setLineDash([4 / camera.scale, 3 / camera.scale]);
      ctx.beginPath();
      ctx.moveTo(path[0]!.x, path[0]!.y);
      for (const point of path.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.stroke();
    },
    overlayBounds(view: ToolView<T>): Rect | undefined {
      if (path === undefined || path.length < 2) return NO_AREA;
      const box = boundsOf(path);
      const reach = 1 / view.camera.scale;
      return { x: box.x - reach, y: box.y - reach, width: box.width + reach * 2, height: box.height + reach * 2 };
    },
  };
}
