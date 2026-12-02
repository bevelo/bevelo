// The frame tool: drag a box, get a frame, and the top-level elements wholly inside it join it.
//
// A frame is a container with its own box (structure.ts). The tool needs the host's parent field,
// because joining is a write of that field; without one it still draws the frame, and nothing joins.
// The new frame is placed just below the lowest element it adopts, so its fill never hides them.
//
// Not in the default tool list: a host opts in by registering it, and its `shape` must answer a
// `frame` intent with an element whose traits say `container: "frame"`.
//
// @experimental — the containment model is new; may change in any minor release.

import type { Point, Rect } from "@bevelo/core";
import { SELECTION_COLOUR } from "../compose";
import { NO_AREA, boxBetween } from "../geometry";
import { orderBetween } from "../order";
import type { CanvasPointerEvent, CanvasTool, ToolContext } from "../tool";
import type { CanvasElement } from "../types";

/** The smallest drag, in CSS pixels on each axis, that makes a frame. */
export const FRAME_THRESHOLD_PX = 8;

/** A box covering every element a document can hold. */
const WHOLE: Rect = { x: -Number.MAX_VALUE, y: -Number.MAX_VALUE, width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function adopt<T extends CanvasElement>(ctx: ToolContext<T>, frameId: string, box: Rect): void {
  const field = ctx.structure.parentField;
  if (field === undefined) return;
  const stack = ctx.document.list(WHOLE);
  const members = stack.filter(
    (element) =>
      element.id !== frameId &&
      ctx.structure.parentOf(element.id) === undefined &&
      ctx.structure.containerOf(element.id) !== "group" &&
      contains(box, element.bounds),
  );
  if (members.length === 0) return;
  for (const member of members) ctx.document.set(member.id, field, frameId);
  // Below the lowest member: between it and whatever sits under it, ignoring the frame itself.
  const lowest = members[0]!;
  const others = stack.filter((element) => element.id !== frameId);
  const under = others[others.findIndex((element) => element.id === lowest.id) - 1];
  ctx.document.set(frameId, "order", orderBetween(under?.order, lowest.order));
}

/** Creates a frame tool. */
export function frameTool<T extends CanvasElement>(): CanvasTool<T> {
  let gesture: { readonly down: CanvasPointerEvent; current: CanvasPointerEvent } | undefined;
  return {
    id: "frame",
    label: "Frame",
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
      const wide = Math.abs(event.screen.x - started.screen.x) >= FRAME_THRESHOLD_PX;
      const tall = Math.abs(event.screen.y - started.screen.y) >= FRAME_THRESHOLD_PX;
      if (!wide || !tall) return;
      const box = boxBetween(started.world as Point, event.world as Point);
      const id = ctx.create({ kind: "frame", bounds: box });
      adopt(ctx, id, box);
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
    drawOverlay(ctx: CanvasRenderingContext2D, camera): void {
      if (gesture === undefined) return;
      const box = boxBetween(gesture.down.world, gesture.current.world);
      ctx.strokeStyle = SELECTION_COLOUR;
      ctx.lineWidth = 1 / camera.scale;
      ctx.setLineDash([]);
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    },
    overlayBounds(view): Rect | undefined {
      if (gesture === undefined) return NO_AREA;
      const box = boxBetween(gesture.down.world, gesture.current.world);
      // The outline is one screen pixel wide, so it reaches half a pixel out: one pixel of margin.
      const margin = 1 / view.camera.scale;
      return { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin };
    },
  };
}
