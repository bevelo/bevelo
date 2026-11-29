// The rest of the cropper's maths: the scale object-fit: cover draws at, a zoom
// range a host can read, a zoom about the pointer, and the crop in the source's
// own pixels.
//
// The first one is the reason this module exists. The cropper computed cover at
// three places — the preview, the crop report and the zoom clamp all asked "how
// big is the image drawn here" — and each wrote `Math.max(vw / w, vh / h)` with
// its own guards. Two of them forgot that a source with no natural size (an
// image still loading) must not divide by zero. The answer is one function.
//
// The pointer-anchored zoom is the gesture a cropper and a zoomable preview
// share: a wheel or a pinch changes the zoom, and the image point under the
// pointer must stay under it, or the gesture feels like the picture is sliding
// away from the cursor. The offset it returns is clamped with the same rule that
// keeps the photograph covering the viewport, so the anchor is honoured as far
// as the clamp allows and no further.
//
// The source rectangle is what a cropper reports to a host that will crop the
// file: the crop box is in viewport pixels, the source is in image pixels, and
// the mapping between them is the cover scale, the zoom and the pan. It is
// clamped to the source because a crop of pixels the image does not have is not
// a crop — the box can only reach outside the picture if the pan or the zoom was
// set past what the clamp allows.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { CropRect, Offset, Size } from "./image-geometry";
import { clampOffset, round2 } from "./image-geometry";

/**
 * The scale object-fit: cover draws a source at in a frame: the larger of the
 * two ratios, so the smaller side overflows rather than leaving a gap.
 *
 * A source or frame with no usable side has no cover scale (0), which is the
 * answer an image that has not loaded yet needs: every geometry function that
 * takes this number treats 0 as "nothing to draw".
 */
export function coverScale(source: Size, frame: Size): number {
  if (
    !(source.width > 0) ||
    !(source.height > 0) ||
    !(frame.width > 0) ||
    !(frame.height > 0)
  ) {
    return 0;
  }
  return Math.max(frame.width / source.width, frame.height / source.height);
}

/** The size a source is drawn at when it covers a frame — coverScale applied,
 * rounded the way every other size in this domain is. */
export function coverSize(source: Size, frame: Size): Size {
  const scale = coverScale(source, frame);
  if (scale === 0) {
    return { width: 0, height: 0 };
  }
  return { width: round2(source.width * scale), height: round2(source.height * scale) };
}

/** The zoom a host allows. */
export interface ZoomRange {
  readonly min: number;
  readonly max: number;
}

/**
 * A zoom range normalised: both ends positive, in order.
 *
 * A host passes its two props; a broken one (an empty input, a string from a
 * form) would otherwise reach a slider's `min`/`max` as NaN. An unusable min is
 * 1, the cropper's own default, and an unusable max collapses to the min rather
 * than inventing a range: the zoom is then fixed, which is honest about there
 * being no range to move in.
 */
export function zoomRange(min: number, max: number): ZoomRange {
  const first = Number.isFinite(min) && min > 0 ? min : 1;
  const second = Number.isFinite(max) && max > 0 ? max : first;
  return { min: Math.min(first, second), max: Math.max(first, second) };
}

/** What a pointer-anchored zoom reads. */
export interface PointerZoom {
  /** The viewport the image is drawn in. */
  readonly viewport: Size;
  /** The pan now, from the image's centre, in viewport pixels. */
  readonly offset: Offset;
  /** The zoom now. */
  readonly zoom: number;
  /** The zoom to move to; assumed already clamped by the caller's range. */
  readonly nextZoom: number;
  /** The pointer, from the viewport's centre, in viewport pixels. */
  readonly anchor: Offset;
}

/**
 * The zoom and pan after zooming with the pointer held over one image point.
 *
 * The image point under the anchor is `(anchor - offset) / zoom` (in the units
 * the image is drawn at zoom 1), and the offset that keeps it under the anchor at
 * the new zoom is `anchor - point * nextZoom`. The result is clamped, so a
 * gesture at the edge of what the pan allows stays where the clamp says instead
 * of breaking the cover.
 *
 * A next zoom that is not a usable scale leaves the view alone: the alternative
 * is a divide by zero that no later gesture can undo.
 */
export function zoomAtPointer(input: PointerZoom): { readonly zoom: number; readonly offset: Offset } {
  const zoom = Number.isFinite(input.zoom) && input.zoom > 0 ? input.zoom : 1;
  const next = input.nextZoom;
  if (!Number.isFinite(next) || next <= 0) {
    return { zoom, offset: input.offset };
  }
  if (
    !Number.isFinite(input.anchor.x) ||
    !Number.isFinite(input.anchor.y) ||
    !Number.isFinite(input.offset.x) ||
    !Number.isFinite(input.offset.y)
  ) {
    return { zoom: next, offset: input.offset };
  }
  const point = {
    x: (input.anchor.x - input.offset.x) / zoom,
    y: (input.anchor.y - input.offset.y) / zoom,
  };
  const offset = {
    x: input.anchor.x - point.x * next,
    y: input.anchor.y - point.y * next,
  };
  return { zoom: next, offset: clampOffset(offset, input.viewport, next) };
}

/** What a source-space crop reads. */
export interface CropSourceInput {
  /** The image's natural size, in its own pixels. */
  readonly source: Size;
  /** The viewport the cropper shows. */
  readonly viewport: Size;
  /** The crop box inside the viewport, from `computeCrop`. */
  readonly crop: CropRect;
  /** The zoom the image is shown at, 1 or more in the cropper's model. */
  readonly zoom: number;
  /** The pan, from the image's centre, in viewport pixels. */
  readonly offset: Offset;
}

/**
 * The part of the source a crop box covers, in the source's own pixels — the
 * rectangle a host hands to a crop of the file.
 *
 * The image is drawn covering the viewport (at the cover scale times the zoom),
 * centred and then panned; the box is in viewport coordinates. Dividing the box
 * by that scale maps it back to source pixels. The result is clamped into the
 * source and rounded to the same two decimals the rest of the domain uses, so a
 * reported crop is a rectangle the image can actually produce.
 */
export function cropSourceRect(input: CropSourceInput): CropRect {
  const scale = coverScale(input.source, input.viewport);
  const drawn = scale * (Number.isFinite(input.zoom) && input.zoom > 0 ? input.zoom : 1);
  if (!(drawn > 0)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const left = (input.viewport.width - input.source.width * drawn) / 2 + input.offset.x;
  const top = (input.viewport.height - input.source.height * drawn) / 2 + input.offset.y;
  const x = clampTo((input.crop.x - left) / drawn, 0, input.source.width);
  const y = clampTo((input.crop.y - top) / drawn, 0, input.source.height);
  const width = Math.min(input.source.width - x, input.crop.width / drawn);
  const height = Math.min(input.source.height - y, input.crop.height / drawn);
  return {
    x: round2(x),
    y: round2(y),
    width: round2(Math.max(0, width)),
    height: round2(Math.max(0, height)),
  };
}

function clampTo(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}
