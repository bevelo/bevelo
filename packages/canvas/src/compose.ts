// The overlay composition: one renderer the engine paints, built from the host's own renderer,
// the selection outline and the active tool's overlay.
//
// The engine has one overlay slot, and it does not learn that there are three layers in it. The
// session wraps the host's renderer here, so the engine sees a single `drawOverlay` with a single
// `overlayBounds`, and the layering is decided in one place:
//
//   host drawOverlay  →  selection outline  →  tool drawOverlay      (bottom to top)
//
// The area the composed overlay claims is the union of what each layer covers this frame and what
// the composed overlay covered last frame. Last frame matters because an outline that moves must
// erase where it was, and the engine cannot know that: the overlay is host state with no element
// behind it.
//
// Zero-size rects need one rule, and it is enforced here rather than trusted to callers. Core's
// `unionRect` does not skip empty boxes, so a zero-size rect at (100, 100) unioned with a real box
// would reach back to the origin. `unionPainted` drops every rect without positive area before it
// unions, and returns a zero-size rect when none is left. Nothing in this file calls `unionRect`
// directly for that reason.
//
// @experimental — follows the tool layer; the selection colour and margins are the first cut.

import { unionRect } from "@ui-kit/core";
import type { Rect } from "@ui-kit/core";
import type { CanvasCamera, CanvasElement, CanvasRenderer } from "./types";
import type { CanvasTool, ToolView } from "./tool";
import { NO_AREA } from "./geometry";

/** The colour selection outlines are drawn in. The same blue canvas-board used. */
export const SELECTION_COLOUR = "#93b4ff";

/** The outline is inset 4 / scale from each element's bounds; with its half-width that paints 5 / scale out. */
const OUTLINE_INSET = 4;
const OUTLINE_HALF_WIDTH = 1;

const EMPTY = NO_AREA;

/**
 * The union of the rects that have positive area, or a zero-size rect when none does.
 *
 * This is the only union the overlay path uses. See the header for why the filter comes first.
 */
export function unionPainted(rects: readonly Rect[]): Rect {
  let union: Rect | undefined;
  for (const rect of rects) {
    if (!(rect.width > 0 && rect.height > 0)) continue;
    union = union === undefined ? rect : unionRect(union, rect);
  }
  return union ?? EMPTY;
}

/** A composed overlay: the renderer the engine paints, and the areas the session needs to invalidate. */
export interface ComposedOverlay<T extends CanvasElement> {
  /** The one renderer the engine is given. Its `drawOverlay` and `overlayBounds` are always defined. */
  readonly renderer: CanvasRenderer<T>;
  /**
   * The area the overlays cover now, or `undefined` for the whole window. It does not include
   * last frame's area; the caller unions that in when it needs both.
   */
  current(): Rect | undefined;
  /** The area recorded at the last paint: what is on screen. `undefined` for the whole window. */
  painted(): Rect | undefined;
}

/**
 * Wraps the host's renderer with the selection outline and the active tool's overlay.
 *
 * `view` and `tool` are read when the overlay is drawn or claimed, not when it is composed, so the
 * composed renderer always sees the selection and tool that are current on that frame.
 */
export function composeRenderer<T extends CanvasElement>(
  host: CanvasRenderer<T>,
  view: () => ToolView<T>,
  tool: () => CanvasTool<T> | undefined,
): ComposedOverlay<T> {
  // Undefined means the whole window was claimed last frame, so the area is unknown and this
  // frame has to clear the window too. Zero means nothing was painted.
  let painted: Rect | undefined = EMPTY;

  /** The host's claim. A host with no overlay claims nothing; one with no `overlayBounds` claims the window. */
  const hostArea = (): Rect | undefined => {
    if (host.drawOverlay === undefined) return EMPTY;
    return host.overlayBounds?.();
  };

  /** The outline's painted area: the selected elements' bounds, widened by the outline's reach. */
  const selectionArea = (current: ToolView<T>): Rect => {
    const boxes: Rect[] = [];
    for (const id of current.selection.ids()) {
      const element = current.document.get(id);
      if (element !== undefined) boxes.push(element.bounds);
    }
    const union = unionPainted(boxes);
    if (union.width === 0) return EMPTY;
    const reach = (OUTLINE_INSET + OUTLINE_HALF_WIDTH) / current.camera.scale;
    return {
      x: union.x - reach,
      y: union.y - reach,
      width: union.width + reach * 2,
      height: union.height + reach * 2,
    };
  };

  /** The active tool's area. A tool without an overlay claims nothing. */
  const toolArea = (current: ToolView<T>): Rect | undefined => {
    const active = tool();
    if (active?.drawOverlay === undefined || active.overlayBounds === undefined) return EMPTY;
    return active.overlayBounds(current);
  };

  const current = (): Rect | undefined => {
    const now = view();
    const parts = [hostArea(), selectionArea(now), toolArea(now)];
    // One part claiming the whole window claims the whole window: a union with it is the window.
    if (parts.some((part) => part === undefined)) return undefined;
    return unionPainted(parts as Rect[]);
  };

  const renderer: CanvasRenderer<T> = {
    draw(ctx, element, camera) {
      host.draw(ctx, element, camera);
    },

    drawOverlay(ctx: CanvasRenderingContext2D, camera: CanvasCamera): void {
      const now = view();
      // Each layer is painted inside its own save/restore, so a layer that sets a dash or a
      // colour cannot leak it into the next one.
      ctx.save();
      try {
        host.drawOverlay?.(ctx, camera);
      } finally {
        ctx.restore();
      }
      ctx.save();
      try {
        drawSelection(ctx, camera, now);
      } finally {
        ctx.restore();
      }
      const active = tool();
      if (active?.drawOverlay !== undefined) {
        ctx.save();
        try {
          active.drawOverlay(ctx, camera, now);
        } finally {
          ctx.restore();
        }
      }
    },

    overlayBounds(): Rect | undefined {
      const now = current();
      // The previous frame's area is erased too. A whole-window claim on either side makes the
      // union the whole window, because the area that was drawn is then not known.
      const claimed = now === undefined || painted === undefined ? undefined : unionPainted([painted, now]);
      painted = now;
      return claimed;
    },
  };

  return {
    renderer,
    current,
    painted: () => painted,
  };
}

/** Strokes a dashed outline round each selected element. Works in world units, like every overlay. */
function drawSelection<T extends CanvasElement>(ctx: CanvasRenderingContext2D, camera: CanvasCamera, view: ToolView<T>): void {
  const ids = view.selection.ids();
  if (ids.length === 0) return;
  // Constant on-screen width and dash: divide by the scale, because the renderer contract leaves
  // that choice to the overlay.
  const scale = camera.scale;
  const inset = OUTLINE_INSET / scale;
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (OUTLINE_HALF_WIDTH * 2) / scale;
  ctx.setLineDash([6 / scale, 4 / scale]);
  for (const id of ids) {
    const element = view.document.get(id);
    if (element === undefined) continue;
    const { x, y, width, height } = element.bounds;
    ctx.strokeRect(x - inset, y - inset, width + inset * 2, height + inset * 2);
  }
}
