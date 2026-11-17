// The select tool: pick elements, drag them, or sweep a marquee to select many.
//
// Pressing on an element outside the selection replaces it with that element; pressing on one
// already in it keeps the group (shift toggles membership instead). Either way the press drags the
// whole selection. Pressing on empty space clears the selection and sweeps a marquee. Dragging
// writes each selected element's `bounds` once per pointer move, so an undo or a remote observer
// sees one write per element per move, and a cancel writes each origin back.
//
// A marquee is answered by `list`, which may return more than intersects (types.ts). The tool
// filters that answer with `intersectRects` before it selects anything; without the filter a
// superset adapter would select elements the marquee never touched.
//
// @experimental — first cut of the selection gesture; the marquee and drag rules are the spec's.

import { intersectRects } from "@ui-kit/core";
import type { Point, Rect } from "@ui-kit/core";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA, boxBetween, outset } from "../geometry";
import type { CanvasTool, CanvasPointerEvent, ToolView } from "../tool";
import type { CanvasElement } from "../types";

/** The dashed marquee is 2 / scale wide, so its outline reaches 1 / scale outside its box. */
const MARQUEE_HALF_WIDTH = 1;

/** Creates a select tool. Each session gets its own, so two sessions never share a drag. */
export function selectTool<T extends CanvasElement>(): CanvasTool<T> {
  // The world point the drag started at, and each dragged element's bounds at that point.
  let drag: { readonly start: Point; readonly origins: ReadonlyMap<string, Rect> } | undefined;
  let marquee: { readonly start: Point; end: Point } | undefined;
  // Where the marquee painted last frame — the claim has to include it or a shrinking sweep
  // leaves its old outline outside the new claim (the same trail the shape tool had).

  return {
    id: "select",
    label: "Select",
    cursor: "default",

    onPointerDown(ctx, event: CanvasPointerEvent): void {
      if (event.button !== 0) return;
      const hit = ctx.engine.hitAt(event.screen);
      if (hit !== undefined) {
        // Shift toggles the element in the selection. Without shift, a press on an element that is
        // already selected keeps the group, so a marquee-selected group drags together; a press on
        // an element outside the selection replaces it.
        if (event.shiftKey) ctx.select([hit], "toggle");
        else if (!ctx.selection.has(hit)) ctx.select([hit], "replace");
        // A shift-press that removed the element leaves nothing to drag.
        if (!ctx.selection.has(hit)) return;
        const origins = new Map<string, Rect>();
        for (const id of ctx.selection.ids()) {
          const element = ctx.document.get(id);
          if (element !== undefined) origins.set(id, element.bounds);
        }
        drag = { start: event.world, origins };
        return;
      }
      ctx.select([], "replace");
      marquee = { start: event.world, end: event.world };
    },

    onPointerMove(ctx, event: CanvasPointerEvent): void {
      if (drag !== undefined) {
        const dx = event.world.x - drag.start.x;
        const dy = event.world.y - drag.start.y;
        // One write per element per move: the field is `bounds`, and the write is the whole box.
        for (const [id, origin] of drag.origins) {
          ctx.document.set(id, "bounds", { x: origin.x + dx, y: origin.y + dy, width: origin.width, height: origin.height });
        }
        return;
      }
      if (marquee !== undefined) marquee.end = event.world;
    },

    onPointerUp(ctx, event: CanvasPointerEvent): void {
      if (drag !== undefined) {
        drag = undefined;
        return;
      }
      if (marquee === undefined) return;
      marquee.end = event.world;
      const box = boxBetween(marquee.start, marquee.end);
      marquee = undefined;
      // `list` may over-answer; intersectRects is the rule that says what the marquee touches.
      const found = ctx.document
        .list(box)
        .filter((element) => intersectRects(element.bounds, box) !== undefined)
        .map((element) => element.id);
      ctx.select(found, "replace");
    },

    cancel(ctx): boolean {
      if (drag !== undefined) {
        // A cancelled drag puts every element back where the press found it.
        for (const [id, origin] of drag.origins) ctx.document.set(id, "bounds", origin);
        drag = undefined;
        return true;
      }
      if (marquee !== undefined) {
        marquee = undefined;
        return true;
      }
      return false;
    },

    deactivate(): void {
      drag = undefined;
      marquee = undefined;
    },

    drawOverlay(ctx: CanvasRenderingContext2D, camera, view: ToolView<T>): void {
      if (marquee === undefined) return;
      const box = boxBetween(marquee.start, marquee.end);
      const scale = view.camera.scale;
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = (MARQUEE_HALF_WIDTH * 2) / scale;
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    },

    overlayBounds(view: ToolView<T>): Rect | undefined {
      if (marquee === undefined) return NO_AREA;
      // Where it painted last frame is the composer's job: its overlayBounds unions the painted
      // area across every layer, in one place.
      return outset(boxBetween(marquee.start, marquee.end), MARQUEE_HALF_WIDTH / view.camera.scale);
    },
  };
}
