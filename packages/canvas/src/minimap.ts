// The minimap: a scaled overview of a document with the main view's window drawn over it, and the
// inverse, a press on the overview turned into a camera for the main view.
//
// Three pure pieces. `minimapLayout` decides what the overview shows (the document's box and the
// window together, so the window rectangle is never off the map) and the one scale and offset that
// fit it into the overview's pixels. `drawMinimap` paints into the overview's context with that
// layout: one filled box per element and the window outlined. `minimapCamera` maps a point on the
// overview back to a main-view camera that centres it, at the main view's scale.
//
// The overview paints boxes, not the host's renderer: at a few world units per pixel an element is a
// handful of pixels, and running every element's real draw for that would cost the whole document's
// paint on every update.
//
// @experimental — a first cut; the overview's look is a host decision it may later take as options.

import type { Camera, Point, Rect, Size } from "@bevelo/core";
import { fitCamera } from "./camera-fit";
import { unionPainted } from "./compose";
import type { CanvasElement } from "./types";

/** How the overview maps world units into its own CSS pixels. */
export interface MinimapLayout {
  /** The overview's camera: world to overview pixels. */
  readonly camera: Camera;
  /** The world box the overview frames: the document's box and the window together. */
  readonly world: Rect;
  /** The overview's size in CSS pixels. */
  readonly size: Size;
}

/** What {@link drawMinimap} paints with. */
export interface MinimapStyle {
  /** The background, or `undefined` to leave the overview transparent. */
  readonly background?: string;
  /** One element's fill. Defaults to a light grey. */
  readonly fill?: string | ((element: CanvasElement) => string);
  /** The window rectangle's stroke. */
  readonly window?: string;
}

/** The room round the framed box, in overview pixels. */
export const MINIMAP_PADDING_PX = 4;

/**
 * The layout that fits the document's box and the main window into an overview of `size` pixels, or
 * `undefined` for an overview with no area.
 */
export function minimapLayout(documentBox: Rect | undefined, window: Rect, size: Size): MinimapLayout | undefined {
  const world = unionPainted(documentBox === undefined ? [window] : [documentBox, window]);
  const framed = world.width > 0 && world.height > 0 ? world : window;
  // No limits: an overview shrinks as far as the document needs and magnifies a tiny one.
  const camera = fitCamera(framed, size, { padding: MINIMAP_PADDING_PX, minScale: Number.MIN_VALUE, maxScale: Number.MAX_VALUE });
  if (camera === undefined) return undefined;
  return { camera, world: framed, size };
}

/**
 * Paints the overview: the background, one box per element and the window outlined.
 *
 * `ctx` is the overview's context with its device pixel ratio already applied, so one unit is one
 * CSS pixel of the overview. The context's state is restored afterwards.
 */
export function drawMinimap<T extends CanvasElement>(
  ctx: CanvasRenderingContext2D,
  layout: MinimapLayout,
  elements: Iterable<T>,
  window: Rect,
  style: MinimapStyle = {},
): void {
  const { camera, size } = layout;
  ctx.save();
  try {
    if (style.background === undefined) ctx.clearRect(0, 0, size.width, size.height);
    else {
      ctx.fillStyle = style.background;
      ctx.fillRect(0, 0, size.width, size.height);
    }
    const fill = style.fill ?? "rgba(200, 200, 210, 0.8)";
    for (const element of elements) {
      const box = toOverview(camera, element.bounds);
      ctx.fillStyle = typeof fill === "string" ? fill : fill(element);
      // At least a pixel each way, so a small element still shows on a large map.
      ctx.fillRect(box.x, box.y, Math.max(1, box.width), Math.max(1, box.height));
    }
    const view = toOverview(camera, window);
    ctx.strokeStyle = style.window ?? "#93b4ff";
    ctx.lineWidth = 1;
    ctx.strokeRect(view.x + 0.5, view.y + 0.5, Math.max(0, view.width - 1), Math.max(0, view.height - 1));
  } finally {
    ctx.restore();
  }
}

/**
 * The main-view camera that centres the world point under `point` on the overview, keeping the
 * main view's scale. `viewport` is the main view's size in CSS pixels.
 */
export function minimapCamera(layout: MinimapLayout, point: Point, main: Camera, viewport: Size): Camera {
  const world = {
    x: (point.x - layout.camera.offset.x) / layout.camera.scale,
    y: (point.y - layout.camera.offset.y) / layout.camera.scale,
  };
  return {
    scale: main.scale,
    offset: { x: viewport.width / 2 - world.x * main.scale, y: viewport.height / 2 - world.y * main.scale },
  };
}

/** A world box in overview pixels. */
function toOverview(camera: Camera, rect: Rect): Rect {
  return {
    x: rect.x * camera.scale + camera.offset.x,
    y: rect.y * camera.scale + camera.offset.y,
    width: rect.width * camera.scale,
    height: rect.height * camera.scale,
  };
}
