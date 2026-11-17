// The pan tool: drags the view, and touches nothing else.
//
// It moves the camera through the engine's `setCamera`, and it never writes the document and never
// paints an overlay. There is no rollback on cancel: a view that moved is not a change anyone
// else needs to know about, so the tool has no uncommitted state to undo.
//
// @experimental — the pan rule is the spec's: the offset is the press-time offset plus the screen
// travel, with the scale held.

import type { CanvasTool } from "../tool";
import type { CanvasCamera, CanvasElement } from "../types";

/** Creates a pan tool. */
export function panTool<T extends CanvasElement>(): CanvasTool<T> {
  // The press point in CSS pixels, and the camera it started from. Null when no pan is on.
  let origin: { readonly screen: { readonly x: number; readonly y: number }; readonly camera: CanvasCamera } | undefined;

  return {
    id: "pan",
    label: "Pan",
    cursor: "grab",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      origin = { screen: event.screen, camera: ctx.camera };
    },

    onPointerMove(ctx, event): void {
      if (origin === undefined) return;
      // The offset is always the press-time offset plus the travel, never the previous frame's:
      // a move that was dropped would otherwise leave the view short by that much for good.
      ctx.engine.setCamera({
        scale: origin.camera.scale,
        offset: {
          x: origin.camera.offset.x + (event.screen.x - origin.screen.x),
          y: origin.camera.offset.y + (event.screen.y - origin.screen.y),
        },
      });
    },

    onPointerUp(): void {
      origin = undefined;
    },

    cancel(): boolean {
      const was = origin !== undefined;
      origin = undefined;
      return was;
    },

    deactivate(): void {
      origin = undefined;
    },
  };
}
