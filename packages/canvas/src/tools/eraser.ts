// The eraser tool: deletes whatever it passes over, including everything stacked under a point.
//
// A press deletes repeatedly at its point: hit, delete, hit again, until nothing is under the
// pointer. Elements stacked on one spot are all removed by one press, which is what a user means by
// erasing a stack. The loop is capped at 64 deletions per sample. Every real stack is far smaller,
// and the cap stops a document whose `delete` silently fails from looping forever.
//
// A drag samples the path at least every 3 CSS pixels, so a fast stroke does not skip an element
// between two pointer events. Deletes go through `document.delete`, so the removals are ordinary
// remove changes; the eraser holds no uncommitted state, and cancel only stops the gesture.
//
// @experimental — the 64 cap and the 3 px spacing are the spec's values.

import type { CanvasTool, ToolContext } from "../tool";
import type { CanvasElement } from "../types";

/** The most elements one sample point deletes. A defence against a delete that never takes effect. */
export const ERASE_LIMIT = 64;

/** The spacing, in CSS pixels, between the samples a drag is split into. */
export const ERASE_SPACING_PX = 3;

/** Creates an eraser tool. */
export function eraserTool<T extends CanvasElement>(): CanvasTool<T> {
  // The last sampled point in CSS pixels, while a press is held. Null otherwise.
  let last: { readonly x: number; readonly y: number } | undefined;

  return {
    id: "eraser",
    label: "Eraser",
    cursor: "not-allowed",

    onPointerDown(ctx, event): void {
      if (event.button !== 0) return;
      last = event.screen;
      eraseAt(ctx, event.screen);
    },

    onPointerMove(ctx, event): void {
      if (last === undefined) return;
      const dx = event.screen.x - last.x;
      const dy = event.screen.y - last.y;
      // At least one sample, so a move that did not travel still erases at the pointer.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / ERASE_SPACING_PX));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        eraseAt(ctx, { x: last.x + dx * t, y: last.y + dy * t });
      }
      last = event.screen;
    },

    onPointerUp(): void {
      last = undefined;
    },

    cancel(): boolean {
      const was = last !== undefined;
      last = undefined;
      return was;
    },

    deactivate(): void {
      last = undefined;
    },
  };
}

/** Deletes every unlocked element under one screen point, topmost first, up to the cap. */
function eraseAt<T extends CanvasElement>(ctx: ToolContext<T>, point: { readonly x: number; readonly y: number }): void {
  for (let count = 0; count < ERASE_LIMIT; count += 1) {
    const id = ctx.engine.hitAt(point);
    if (id === undefined) return;
    const element = ctx.document.get(id);
    if (element !== undefined && ctx.traits(element).locked) return;
    const descendants = ctx.structure.descendantsOf(id);
    if (descendants.some((member) => {
      const child = ctx.document.get(member);
      return child !== undefined && ctx.traits(child).locked;
    })) {
      return;
    }
    for (const member of [...descendants].reverse()) ctx.document.delete(member);
    ctx.document.delete(id);
  }
}
