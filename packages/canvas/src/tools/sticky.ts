// The sticky tool: places a square card where it is clicked, selects it, and stays active.
//
// Placement is one click, not a drag: a sticky is a fixed-size note, so the only geometry a
// press carries is its top-left corner. The element is created through the session's `create`
// — the host's shape builder turns the intent into its own element, and the session checks the
// bounds it returns against the intent's. The new card replaces the selection, which is what
// puts the select tool's corner handles on it immediately: "place" and "it is the lone
// selection" are one gesture, and a user can drag a handle or press Escape without clicking
// twice.
//
// Like the text tool it stays active after placing, so several notes drop in a row. It has no
// overlay and no gesture state: a click is a commit, so there is nothing uncommitted to cancel.
//
// @experimental — the card size is the spec's first value, carried by the intent like the text
// tool's box.

import type { CanvasTool } from "../tool";
import type { CanvasElement } from "../types";

/** The box a new sticky element is given, in world units. */
export const STICKY_SIZE = { width: 160, height: 160 } as const;

/** Creates a sticky tool. It has no overlay and no gesture state. */
export function stickyTool<T extends CanvasElement>(): CanvasTool<T> {
  return {
    id: "sticky",
    label: "Sticky",
    cursor: "copy",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      const at = { x: event.world.x, y: event.world.y };
      const id = ctx.create({
        kind: "sticky",
        at,
        bounds: { x: at.x, y: at.y, width: STICKY_SIZE.width, height: STICKY_SIZE.height },
      });
      ctx.select([id], "replace");
    },
  };
}
