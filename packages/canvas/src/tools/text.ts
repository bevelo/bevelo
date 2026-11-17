// The text tool: places a text element where it is clicked and selects it.
//
// Editing the text is not in this package's first batch. The tool only creates the element, with a
// fixed 160 × 32 world-unit box whose top-left corner is the click, and leaves it selected so the
// host can open its own editor on it. It stays active after placing, so a user can drop several in
// a row.
//
// @experimental — the box size is the spec's first value. The intent carries it, so a host that
// wants a measured box can change it when the tool learns to ask for one.

import type { CanvasTool } from "../tool";
import type { CanvasElement } from "../types";

/** The box a new text element is given, in world units. */
export const TEXT_BOX = { width: 160, height: 32 } as const;

/** Creates a text tool. It has no overlay and no gesture state. */
export function textTool<T extends CanvasElement>(): CanvasTool<T> {
  return {
    id: "text",
    label: "Text",
    cursor: "text",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      const at = { x: event.world.x, y: event.world.y };
      const id = ctx.create({
        kind: "text",
        at,
        bounds: { x: at.x, y: at.y, width: TEXT_BOX.width, height: TEXT_BOX.height },
      });
      ctx.select([id], "replace");
    },
  };
}
