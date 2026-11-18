// One render of a document into a standalone bitmap: the "export a PNG" primitive.
//
// The renderer's contract (types.ts) says the context already carries the camera, so the only
// thing this function adds to a paint is that camera itself: it allocates a canvas sized to the
// bounds, sets the camera transform, and lets the host's renderer draw the document's elements.
// The overlay is deliberately not composed in — the selection outline, the handles and a tool's
// preview are session state a screenshot should not contain; a host that wants chrome in its
// export needs a different API, decided then.
//
// The DOM is touched only inside the default factory, and only when it runs: the capabilities
// gate imports `src/index.ts` in a bare Node process with no DOM, so a module that reached for
// `document` at the top level would fail that import. A test injects a stub factory instead.
//
// @experimental — new surface; the signature may change in any minor release.

import { MAX_BACKING_SIDE } from "@ui-kit/core";
import type { Rect } from "@ui-kit/core";
import { unionPainted } from "./compose";
import { outset } from "./geometry";
import type { CanvasCamera, CanvasDocument, CanvasElement, CanvasRenderer } from "./types";

/** The world rect the default bounds read over: the whole world, like the session's order window. */
const WORLD: Rect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/**
 * Builds the bitmap target: a canvas of the given pixel size and its 2D context.
 *
 * The default touches `globalThis.document`, so a caller without a DOM must supply its own —
 * a test, a worker, a host that composites several canvases into one buffer.
 */
export type BitmapCanvasFactory = (
  width: number,
  height: number,
) => { readonly canvas: HTMLCanvasElement; readonly context: CanvasRenderingContext2D };

/** What {@link renderToBitmap} takes. */
export interface RenderToBitmapOptions<T extends CanvasElement> {
  /** The document to render. Read-only: the export never writes. */
  readonly document: CanvasDocument<T>;
  /** The host's own paint, one element at a time. The overlay is not drawn. */
  readonly renderer: CanvasRenderer<T>;
  /** The world rect to render. Defaults to the union of every element's bounds; an empty or zero-area union throws (pass an explicit rect to draw a blank bitmap). */
  readonly bounds?: Rect;
  /** World units of margin round the bounds; 0 by default. */
  readonly padding?: number;
  /** Bitmap pixels per world unit; 1 by default. A 2× export is `scale: 2` — the engine's per-axis device-pixel-ratio logic is not part of this path. */
  readonly scale?: number;
  /** A CSS colour for the background, painted before any element. `null` (the default) leaves the bitmap transparent. */
  readonly background?: string | null;
  /** Builds the canvas and context. Defaults to a fresh `document.createElement("canvas")`. */
  readonly canvasFactory?: BitmapCanvasFactory;
}

/** What {@link renderToBitmap} produced. */
export interface RenderedBitmap {
  /** A PNG data URL of the whole bitmap. */
  readonly dataUrl: string;
  /** The canvas the renderer drew into. */
  readonly canvas: HTMLCanvasElement;
  /** The bitmap's width in pixels: `ceil((bounds.width + 2·padding) · scale)`. */
  readonly width: number;
  /** The bitmap's height in pixels. */
  readonly height: number;
  /**
   * The camera the renderer was given, and the one the transform encodes:
   * `bitmap = scale · world + offset`, with the offset placing the bounds' top-left corner at
   * the padding's edge. A bounds far from the world origin lands on the bitmap all the same.
   */
  readonly camera: CanvasCamera;
}

/**
 * The default factory. A module-top-level arrow constant that only touches the DOM in its body:
 * importing this module in Node must not need a `document`, and calling it must not need one
 * until here.
 */
const defaultBitmapFactory: BitmapCanvasFactory = (width, height) => {
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  // The declared type is non-null, but a browser out of GPU memory answers null: the cast only
  // satisfies the signature, and the null value still reaches renderToBitmap's own check.
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  return { canvas, context };
};

/**
 * Renders a document to a standalone bitmap and returns its PNG data URL.
 *
 * The elements are the document's, drawn in ascending order straight through the host's
 * renderer — the same `draw` a frame uses, with the camera this function declares, so what an
 * export shows is what the canvas would have painted at scale 1 over that rect.
 *
 * Throws, with the reason named, when the padding or scale is not a usable number, when there
 * are no bounds with area to draw (an empty document, or a rect that was passed empty), or
 * when the bitmap would exceed {@link MAX_BACKING_SIDE} on a side — a canvas the browser would
 * refuse anyway, and failing here beats silently squashing the export to fit.
 */
export function renderToBitmap<T extends CanvasElement>(options: RenderToBitmapOptions<T>): RenderedBitmap {
  const padding = options.padding ?? 0;
  const scale = options.scale ?? 1;
  if (!Number.isFinite(padding) || padding < 0) {
    throw new Error("renderToBitmap: padding must be a finite number of 0 or more");
  }
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error("renderToBitmap: scale must be a finite number above 0");
  }

  const bounds =
    options.bounds ?? unionPainted(options.document.list(WORLD).map((element) => element.bounds));
  if (!(bounds.width > 0 && bounds.height > 0)) {
    throw new Error("renderToBitmap: the bounds have no area; pass an explicit bounds to draw a blank bitmap");
  }

  const width = Math.ceil((bounds.width + padding * 2) * scale);
  const height = Math.ceil((bounds.height + padding * 2) * scale);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width > MAX_BACKING_SIDE || height > MAX_BACKING_SIDE) {
    throw new Error(
      `renderToBitmap: a ${String(width)}×${String(height)} bitmap exceeds the ${String(MAX_BACKING_SIDE)}-pixel side limit`,
    );
  }

  const target = (options.canvasFactory ?? defaultBitmapFactory)(width, height);
  if (target.context === null) {
    throw new Error("renderToBitmap: the canvas factory returned no 2d context");
  }
  const ctx: CanvasRenderingContext2D = target.context;

  // The background fills at the context's fresh identity transform, before the camera goes on:
  // it covers the whole bitmap, padding included.
  if (options.background !== undefined && options.background !== null) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, width, height);
  }

  // bitmap = scale · world + offset, with the offset parking the bounds' top-left corner at the
  // padding's edge — the same convention the declared camera below states, so a renderer that
  // trusts its camera and a context that carries the transform cannot disagree.
  const offsetX = (padding - bounds.x) * scale;
  const offsetY = (padding - bounds.y) * scale;
  const camera: CanvasCamera = { scale, offset: { x: offsetX, y: offsetY } };
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  for (const element of options.document.list(outset(bounds, padding))) {
    options.renderer.draw(ctx, element, camera);
  }

  return {
    dataUrl: target.canvas.toDataURL("image/png"),
    canvas: target.canvas,
    width,
    height,
    camera,
  };
}
