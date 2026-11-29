// The image cropper's geometry: a size, an offset, a crop rectangle and the
// clamp that keeps the photograph covering its viewport.
//
// This block used to live inside `image.ts`. It moved here unchanged when the
// image domain grew its crop, srcset and orientation completions: those modules
// read the clamp and the rectangle shapes, and reading them from `image.ts`
// while `image.ts` re-exported the completions would be an import cycle. The
// public names are still published from `image.ts`, so nothing a host imports
// moved.
//
// The model is the cropper's: the image covers its viewport at zoom 1 (a
// stylesheet does that with object-fit: cover), so the overflow at zoom Z is
// viewport * (Z - 1) and the image can move by at most half of it. That is what
// keeps a pan from revealing the empty page behind the photograph.
//
// @stable — shipped: a component relies on this module, so its names follow semver.

/** A width and a height in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A position in pixels; the cropper's is measured from the image's centre. */
export interface Offset {
  readonly x: number;
  readonly y: number;
}

/** The crop rectangle, in viewport pixels. */
export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Rounds to the pixel precision a layout shows.
 *
 * Two decimals, not whole pixels: a fractional CSS pixel is a real position and
 * rounding it to an integer would make a pan jump by a pixel at some zoom levels.
 * Exported because the image completion rounds the same way and a second
 * precision would make a crop report a different rectangle than the box it was
 * computed from.
 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Keeps a zoom inside the range the host allowed. A non-finite zoom is the
 * minimum: a broken number must not become an infinite scale. */
export function clampZoom(zoom: number, min: number, max: number): number {
  if (!Number.isFinite(zoom)) {
    return min;
  }
  const lower = Math.min(min, max);
  const upper = Math.max(min, max);
  return Math.min(upper, Math.max(lower, zoom));
}

/**
 * How far the image may be panned on each axis before the viewport shows
 * through.
 *
 * At zoom 1 the image exactly covers the viewport, so there is nowhere to go;
 * every extra unit of zoom adds one viewport's worth of image, half of which
 * can be revealed on each side.
 */
export function maxOffset(viewport: Size, zoom: number): Offset {
  const overflowX = Math.max(0, viewport.width * (zoom - 1));
  const overflowY = Math.max(0, viewport.height * (zoom - 1));
  return { x: overflowX / 2, y: overflowY / 2 };
}

/** Clamps an offset into what keeps the image covering the viewport. */
export function clampOffset(offset: Offset, viewport: Size, zoom: number): Offset {
  const limit = maxOffset(viewport, zoom);
  return {
    x: round2(Math.min(limit.x, Math.max(-limit.x, offset.x))),
    y: round2(Math.min(limit.y, Math.max(-limit.y, offset.y))),
  };
}

/**
 * The crop rectangle for a viewport and an optional aspect ratio.
 *
 * Without an aspect the crop is the whole viewport, because the viewport is
 * already the window the user framed. With one it is the largest rectangle of
 * that aspect that fits, centred: the constraint has to cost as little of the
 * visible image as possible, and the edges stay even on both sides.
 */
export function computeCrop(input: {
  readonly viewport: Size;
  readonly aspect?: number | undefined;
}): CropRect {
  const { width, height } = input.viewport;
  const aspect = input.aspect;
  if (aspect === undefined || !Number.isFinite(aspect) || aspect <= 0) {
    return { x: 0, y: 0, width, height };
  }
  const cropWidth = Math.min(width, height * aspect);
  const cropHeight = aspect === 0 ? height : cropWidth / aspect;
  return {
    x: round2((width - cropWidth) / 2),
    y: round2((height - cropHeight) / 2),
    width: round2(cropWidth),
    height: round2(cropHeight),
  };
}
