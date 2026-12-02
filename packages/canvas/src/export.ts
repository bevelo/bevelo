// One render of a document into a standalone picture: the "export a PNG" and "export an SVG" primitives.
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

import { MAX_BACKING_SIDE } from "@bevelo/core";
import type { Rect } from "@bevelo/core";
import { unionPainted } from "./compose";
import { outset } from "./geometry";
import type { MeasureText } from "./draw";
import { createSvgContext } from "./svg";
import type { SvgContextOptions } from "./svg";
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

/** The padded bounds, the output size and the camera one export draws with, validated. */
interface ExportFrame {
  readonly bounds: Rect;
  readonly padding: number;
  readonly width: number;
  readonly height: number;
  readonly camera: CanvasCamera;
}

/**
 * Validates an export's padding, scale and bounds, and derives its size and camera.
 *
 * Shared by the bitmap and the SVG export, so both read the same elements over the same rect and place
 * them with the same camera: `output = scale · world + offset`, the offset parking the bounds' top-left
 * corner at the padding's edge. `name` prefixes every error.
 */
function exportFrame<T extends CanvasElement>(
  name: string,
  options: { readonly document: CanvasDocument<T>; readonly bounds?: Rect; readonly padding?: number; readonly scale?: number },
): ExportFrame {
  const padding = options.padding ?? 0;
  const scale = options.scale ?? 1;
  if (!Number.isFinite(padding) || padding < 0) {
    throw new Error(`${name}: padding must be a finite number of 0 or more`);
  }
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(`${name}: scale must be a finite number above 0`);
  }
  const bounds =
    options.bounds ?? unionPainted(options.document.list(WORLD).map((element) => element.bounds));
  if (!(bounds.width > 0 && bounds.height > 0)) {
    throw new Error(`${name}: the bounds have no area; pass an explicit bounds to draw a blank picture`);
  }
  const width = Math.ceil((bounds.width + padding * 2) * scale);
  const height = Math.ceil((bounds.height + padding * 2) * scale);
  const camera: CanvasCamera = { scale, offset: { x: (padding - bounds.x) * scale, y: (padding - bounds.y) * scale } };
  return { bounds, padding, width, height, camera };
}

/** Paints the background at the identity transform, then every element under the camera. */
function paintFrame<T extends CanvasElement>(
  ctx: CanvasRenderingContext2D,
  frame: ExportFrame,
  options: { readonly document: CanvasDocument<T>; readonly renderer: CanvasRenderer<T>; readonly background?: string | null },
): void {
  // The background fills at the context's fresh identity transform, before the camera goes on:
  // it covers the whole output, padding included.
  if (options.background !== undefined && options.background !== null) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, frame.width, frame.height);
  }
  // The transform and the declared camera are one convention, so a renderer that trusts its camera and
  // a context that carries the transform cannot disagree.
  const { scale, offset } = frame.camera;
  ctx.setTransform(scale, 0, 0, scale, offset.x, offset.y);
  for (const element of options.document.list(outset(frame.bounds, frame.padding))) {
    options.renderer.draw(ctx, element, frame.camera);
  }
}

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
  const frame = exportFrame("renderToBitmap", options);
  const { width, height } = frame;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width > MAX_BACKING_SIDE || height > MAX_BACKING_SIDE) {
    throw new Error(
      `renderToBitmap: a ${String(width)}×${String(height)} bitmap exceeds the ${String(MAX_BACKING_SIDE)}-pixel side limit`,
    );
  }

  const target = (options.canvasFactory ?? defaultBitmapFactory)(width, height);
  if (target.context === null) {
    throw new Error("renderToBitmap: the canvas factory returned no 2d context");
  }
  paintFrame(target.context, frame, options);

  return {
    dataUrl: target.canvas.toDataURL("image/png"),
    canvas: target.canvas,
    width,
    height,
    camera: frame.camera,
  };
}

/** What {@link renderToSvg} takes. */
export interface RenderToSvgOptions<T extends CanvasElement> {
  /** The document to render. Read-only: the export never writes. */
  readonly document: CanvasDocument<T>;
  /** The host's own paint, one element at a time, given the SVG context. The overlay is not drawn. */
  readonly renderer: CanvasRenderer<T>;
  /** The world rect to render, defaulting and validated as for {@link renderToBitmap}. */
  readonly bounds?: Rect;
  /** World units of margin round the bounds; 0 by default. */
  readonly padding?: number;
  /** SVG units per world unit; 1 by default. */
  readonly scale?: number;
  /** A CSS colour for a background rect under every element. `null` (the default) leaves it transparent. */
  readonly background?: string | null;
  /** Answers the context's `measureText`; see {@link SvgContextOptions.measure}. */
  readonly measure?: MeasureText;
  /** The URL a drawn image points at; see {@link SvgContextOptions.imageHref}. */
  readonly imageHref?: (source: CanvasImageSource) => string;
  /** Prefixes the SVG's ids; see {@link SvgContextOptions.idPrefix}. */
  readonly idPrefix?: string;
}

/** What {@link renderToSvg} produced. */
export interface RenderedSvg {
  /** The SVG document as markup, with a `0 0 width height` viewBox. */
  readonly svg: string;
  /** The SVG's width: the same number {@link renderToBitmap} gives the bitmap for the same options. */
  readonly width: number;
  /** The SVG's height. */
  readonly height: number;
  /** The camera the renderer was given, as for {@link RenderedBitmap.camera}. */
  readonly camera: CanvasCamera;
}

/**
 * Renders a document to a standalone SVG, through the same renderer a frame and the bitmap use.
 *
 * The renderer draws into {@link createSvgContext}'s recording context, so each shape has one paint path
 * for every target. The bounds, padding, scale and background follow {@link renderToBitmap}'s rules, and
 * the size is the bitmap's, so the two exports of one board line up. There is no side limit, since no
 * bitmap is allocated. A renderer that reaches for a context member the SVG context does not implement
 * throws that member's name.
 */
export function renderToSvg<T extends CanvasElement>(options: RenderToSvgOptions<T>): RenderedSvg {
  const frame = exportFrame("renderToSvg", options);
  const target = createSvgContext({
    width: frame.width,
    height: frame.height,
    ...(options.measure === undefined ? {} : { measure: options.measure }),
    ...(options.imageHref === undefined ? {} : { imageHref: options.imageHref }),
    ...(options.idPrefix === undefined ? {} : { idPrefix: options.idPrefix }),
  });
  paintFrame(target.context, frame, options);
  return { svg: target.toSvg(), width: frame.width, height: frame.height, camera: frame.camera };
}
