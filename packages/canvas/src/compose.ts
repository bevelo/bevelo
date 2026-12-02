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

import { unionRect } from "@bevelo/core";
import type { Point, Rect } from "@bevelo/core";
import type { CanvasCamera, CanvasElement, CanvasRenderer } from "./types";
import type { CanvasTool, ToolView } from "./tool";
import { NO_AREA } from "./geometry";
import { rotateHandlePoint, ROTATE_HANDLE_RADIUS_PX } from "./rotation";
import { handlePoints, handleTarget } from "./handles";

/** The colour selection outlines are drawn in. The same blue canvas-board used. */
export const SELECTION_COLOUR = "#93b4ff";

/** The outline is inset 4 / scale from each element's bounds; with its half-width that paints 5 / scale out. */
const OUTLINE_INSET = 4;
const OUTLINE_HALF_WIDTH = 1;

/**
 * The corner handles a lone selection gets, in screen pixels.
 *
 * Corners only, not eight-way: the "anchor is the opposite corner" rule holds for a corner
 * handle, while an edge-midpoint handle anchors to a whole edge and would need its own
 * per-axis minimum and clamp, for a payoff (rotation is not supported) that does not exist.
 * The values are screen pixels, so each world size is the pixel count divided by the camera
 * scale — the same conversion the outline's inset uses.
 *
 * - {@link HANDLE_SIZE_PX}: the handle square's side. Its centre sits **on the bounds corner**,
 *   because the hit test and the resize gesture both anchor to that corner — a handle drawn on
 *   an outset outline's corner would sit where the gesture does not act.
 * - {@link HANDLE_HIT_PX}: the press radius around a corner. A half-side is 4 px, so this is
 *   that plus 2 px of slack.
 * - {@link HANDLE_BORDER_PX}: the border a handle strokes with. Half of it joins the half-side
 *   in what the handle paints, which is why the claim below takes a `max` with the outline's
 *   reach rather than trusting either alone.
 * - {@link MIN_SIZE_PX}: the smallest a resized element may become, measured on screen — the
 *   handle must never shrink smaller than the square it is painted on (the same screen
 *   threshold rule shape.ts uses). World minimum = pixels / camera scale.
 *
 * The select tool reads these for its hit test, so the handle you see is the handle you press.
 */
export const HANDLE_SIZE_PX = 8;
export const HANDLE_HIT_PX = 6;
export const HANDLE_BORDER_PX = 1;
export const MIN_SIZE_PX = 8;

/** The white a handle is filled with, over the bounds it sits on. */
const HANDLE_FILL = "#ffffff";

/** The four corners of a bounds, named for the resize gesture and the draw to agree. */
export type HandleCorner = "nw" | "ne" | "sw" | "se";

/** The corner names in the order they are drawn and hit-tested. */
export const HANDLE_CORNERS: readonly HandleCorner[] = ["nw", "ne", "sw", "se"];

/** The world point of one bounds corner — the anchor the draw, the hit test and the gesture all share. */
export function cornerPoint(bounds: Rect, corner: HandleCorner): Point {
  const x = corner === "nw" || corner === "sw" ? bounds.x : bounds.x + bounds.width;
  const y = corner === "nw" || corner === "ne" ? bounds.y : bounds.y + bounds.height;
  return { x, y };
}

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
    if (!(current.camera.scale > 0) || !Number.isFinite(current.camera.scale)) return EMPTY;
    const boxes: Rect[] = [];
    for (const id of current.selection.ids()) {
      const element = current.document.get(id);
      if (element !== undefined) boxes.push(element.bounds);
    }
    // A lone selection's rotate handle sits above the box, outside the outline's reach.
    const ids = current.selection.ids();
    if (ids.length === 1 && current.rotation !== undefined && boxes[0] !== undefined) {
      const handle = rotateHandlePoint(boxes[0], current.camera.scale);
      const radius = (ROTATE_HANDLE_RADIUS_PX + HANDLE_BORDER_PX) / current.camera.scale;
      boxes.push({ x: handle.x - radius, y: handle.y - radius, width: radius * 2, height: radius * 2 });
    }
    const union = unionPainted(boxes);
    if (union.width === 0) return EMPTY;
    // Whatever paints outside the bounds has to be inside the claim. The outline reaches
    // (inset + half width) / scale; a lone selection's handles reach half a side plus half the
    // border. Today both are 5 px, so the max is the same number — the point of the max is to
    // make "the handles are inside the claim" a rule instead of a coincidence the day either
    // constant moves. The composer unions the previous frame's area itself, so a claim that
    // shrinks still erases what it painted before.
    const reach =
      Math.max(OUTLINE_INSET + OUTLINE_HALF_WIDTH, HANDLE_SIZE_PX / 2 + HANDLE_BORDER_PX) /
      current.camera.scale;
    return {
      x: union.x - reach,
      y: union.y - reach,
      width: union.width + reach * 2,
      height: union.height + reach * 2,
    };
  };

  /** The active tool's area. A tool with `drawOverlay` and no `overlayBounds` claims the whole window. */
  const toolArea = (current: ToolView<T>): Rect | undefined => {
    const active = tool();
    if (active?.drawOverlay === undefined) return EMPTY;
    if (active.overlayBounds === undefined) return undefined;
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
      //
      // The save/restore alone does not keep shadows out: the engine paints elements and this
      // overlay on the *same* context with no state isolation between the passes, and a
      // restore only rewinds to a snapshot — it never clears what the last element left. So
      // each layer starts by resetting the four shadow fields itself: an overlay layer is
      // clean unless it sets a shadow deliberately, the same invariant the element helpers
      // follow ("the next draw supplies its own state"). This covers the marquee and the
      // shape preview too — both paint in the tool layer — so the kit's own overlay never
      // inherits an element's shadow.
      ctx.save();
      resetShadow(ctx);
      try {
        host.drawOverlay?.(ctx, camera);
      } finally {
        ctx.restore();
      }
      ctx.save();
      resetShadow(ctx);
      try {
        drawSelection(ctx, camera, now);
      } finally {
        ctx.restore();
      }
      const active = tool();
      if (active?.drawOverlay !== undefined) {
        ctx.save();
        resetShadow(ctx);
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

/**
 * Clears the four canvas shadow fields. Element draws set their own; an overlay layer that
 * wanted a shadow would set one explicitly after this.
 */
function resetShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = "transparent";
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.shadowBlur = 0;
}

/** Strokes a dashed outline round each selected element, and a lone selection's corner handles. Works in world units, like every overlay. */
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
  // The handles are the ones the select tool hit-tests (handles.ts): a lone box, a turned frame, or
  // the union box of a selection whose members scale with it.
  const target = handleTarget(view);
  if (target?.kind === "selection") {
    ctx.setLineDash([]);
    ctx.strokeRect(target.box.x, target.box.y, target.box.width, target.box.height);
  }
  if (target !== undefined) drawHandles(ctx, scale, handlePoints(target, scale).map(([, point]) => point));
  if (ids.length !== 1) return;
  const first = ids[0];
  const only = first === undefined ? undefined : view.document.get(first);
  if (only === undefined || view.traits(only).locked) return;
  if (view.rotation?.canRotate(only) === true) drawRotateHandle(ctx, scale, only.bounds);
}

/** A stem from the top edge's midpoint and a white circle at its end: the rotate handle. */
function drawRotateHandle(ctx: CanvasRenderingContext2D, scale: number, bounds: Rect): void {
  const handle = rotateHandlePoint(bounds, scale);
  const radius = ROTATE_HANDLE_RADIUS_PX / scale;
  ctx.setLineDash([]);
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  ctx.beginPath();
  ctx.moveTo(handle.x, bounds.y);
  ctx.lineTo(handle.x, handle.y + radius);
  ctx.stroke();
  ctx.fillStyle = HANDLE_FILL;
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/**
 * A white square on each corner of the bounds, edged in the selection colour.
 *
 * The centres are the bounds corners, not an outset outline's corners: the select tool's hit
 * test and its resize gesture both anchor to the bounds corner, and a handle drawn anywhere
 * else would sit where the gesture does not act.
 */
function drawHandles(ctx: CanvasRenderingContext2D, scale: number, points: readonly Point[]): void {
  const size = HANDLE_SIZE_PX / scale;
  const half = size / 2;
  // The outline set a dash above; a handle is solid, and a dash would survive into the next
  // overlay that forgets to reset it.
  ctx.setLineDash([]);
  ctx.fillStyle = HANDLE_FILL;
  ctx.strokeStyle = SELECTION_COLOUR;
  ctx.lineWidth = (HANDLE_BORDER_PX * 2) / scale;
  for (const anchor of points) {
    const x = anchor.x - half;
    const y = anchor.y - half;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);
  }
}
