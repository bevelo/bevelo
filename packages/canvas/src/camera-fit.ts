// Camera fit: the camera that shows a set of boxes whole, and the box a document's elements cover.
//
// Both are pure. A host reads its document or its selection into a box, asks for the camera that
// frames it in the surface, and hands that camera to `engine.setCamera`. Nothing here reads the
// engine or the session, so "zoom to fit" and "zoom to selection" are two lines in a host.
//
// The edge cases each have one answer:
//
// - Nothing to show (no elements, a non-finite box, a surface with no area): `undefined`, and the
//   host keeps the camera it has.
// - A box with no width or no height (a single point, a hairline): the zero side constrains nothing,
//   so the scale comes from the other side, or is `maxScale` when both are zero. The box's centre is
//   still the surface's centre.
// - Padding that would leave no room on an axis is dropped on that axis: the box outranks the margin.
// - The scale is clamped to `[minScale, maxScale]`, read as a pair whichever way round they come.
//
// @experimental — follows the engine's camera; the defaults are a first cut.

import { clampScale } from "@bevelo/core";
import type { Camera, Rect, Size } from "@bevelo/core";
import { unionPainted } from "./compose";
import type { CanvasDocument, CanvasElement } from "./types";

/** How a fit is framed. */
export interface FitCameraOptions {
  /** Screen pixels of room on every side. Defaults to 0. */
  readonly padding?: number;
  /** The furthest out the fit may zoom. Defaults to 0.1. */
  readonly minScale?: number;
  /** The furthest in the fit may zoom. Defaults to 1, so a fit never magnifies unless asked to. */
  readonly maxScale?: number;
}

/** The defaults {@link fitCamera} uses. */
export const FIT_CAMERA_DEFAULTS = { padding: 0, minScale: 0.1, maxScale: 1 } as const;

/** The world window a document is read over when no window is given. */
const WORLD: Rect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/** A positive finite number, or the fallback. */
function positive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** The union of the boxes, or `undefined` when there are none with area. */
export function boundsOfElements(elements: Iterable<{ readonly bounds: Rect }>): Rect | undefined {
  const boxes: Rect[] = [];
  for (const element of elements) boxes.push(element.bounds);
  const union = unionPainted(boxes);
  return union.width > 0 && union.height > 0 ? union : undefined;
}

/**
 * The box every element of a document covers, or `undefined` for an empty document.
 *
 * Reads `list(window)`, so a host whose document lives inside a known region can pass it; the
 * default is the same wide window the session reads its order keys over.
 */
export function documentBounds<T extends CanvasElement>(document: CanvasDocument<T>, window: Rect = WORLD): Rect | undefined {
  return boundsOfElements(document.list(window));
}

/**
 * The camera that shows `bounds` whole and centred in a surface of `viewport` CSS pixels, or
 * `undefined` when there is nothing to fit or nowhere to fit it.
 */
export function fitCamera(bounds: Rect | undefined, viewport: Size, options: FitCameraOptions = {}): Camera | undefined {
  if (bounds === undefined) return undefined;
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return undefined;
  if (!(viewport.width > 0 && viewport.height > 0) || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)) {
    return undefined;
  }
  const padding = options.padding !== undefined && Number.isFinite(options.padding) && options.padding > 0 ? options.padding : 0;
  const padX = padding * 2 < viewport.width ? padding : 0;
  const padY = padding * 2 < viewport.height ? padding : 0;
  const minScale = positive(options.minScale, FIT_CAMERA_DEFAULTS.minScale);
  const maxScale = positive(options.maxScale, FIT_CAMERA_DEFAULTS.maxScale);
  const width = Math.max(0, bounds.width);
  const height = Math.max(0, bounds.height);
  const byWidth = width > 0 ? (viewport.width - padX * 2) / width : Infinity;
  const byHeight = height > 0 ? (viewport.height - padY * 2) / height : Infinity;
  const raw = Math.min(byWidth, byHeight);
  // Both sides zero is a point: the upper limit, because nothing constrains the zoom.
  const scale = clampScale(raw === Infinity ? Math.max(minScale, maxScale) : raw, minScale, maxScale);
  const centreX = bounds.x + width / 2;
  const centreY = bounds.y + height / 2;
  return {
    scale,
    offset: { x: viewport.width / 2 - centreX * scale, y: viewport.height / 2 - centreY * scale },
  };
}
