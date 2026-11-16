// EXIF orientation as a decision. A camera writes one of eight orientations into
// a photo's metadata; a browser that honours it turns the file by 0, 90, 180 or
// 270 degrees and may mirror it, and a canvas that ignores it draws a portrait
// photo on its side.
//
// The eight values are not eight independent cases. Four describe an upright
// photo (as stored, mirrored, a half turn, mirrored and a half turn) and four are
// the same four with the axes swapped — which is the fact a cropper needs,
// because the output's width and height are the source's swapped for 5 to 8.
// Writing the table once here means a host reads "does this photo turn sideways"
// instead of re-deriving it from a range check that gets 4 and 5 confused.
//
// The transform is returned as values, not as a canvas call, because the maths
// has to be testable and because the adapter that writes it is the only file in
// this domain allowed to touch an element. A host applies it as: translate to the
// centre of the output, rotate by `rotation`, scale by the flips, then draw the
// source centred on its own centre — the order that makes every one of the eight
// come out upright.
//
// A number outside 1..8 (a file with no orientation tag reads 0 or undefined) is
// 1, "already upright": the alternative is to drop the image from a layout
// because its metadata was absent.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Size } from "./image-geometry";

/** The eight EXIF orientation values. */
export type ExifOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** The values in order, for a host that builds a probe or a test table. */
export const EXIF_ORIENTATIONS: readonly ExifOrientation[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** How a picture is turned and mirrored to read upright. */
export interface OrientationTransform {
  /** Degrees to rotate clockwise, as a canvas rotation. */
  readonly rotation: 0 | 90 | 180 | 270;
  /** Whether the turned picture is mirrored left to right. */
  readonly flipX: boolean;
  /** Whether it is mirrored top to bottom. */
  readonly flipY: boolean;
}

/**
 * The orientation a metadata value means.
 *
 * Only the integers 1 to 8 are orientations; 0, a negative, a fraction or a
 * missing tag is 1. The spec's "the value is a hint" is taken literally: an
 * image with no usable hint is shown as stored.
 */
export function exifOrientation(value: number | null | undefined): ExifOrientation {
  if (value === null || value === undefined || !Number.isInteger(value) || value < 1 || value > 8) {
    return 1;
  }
  return value as ExifOrientation;
}

/**
 * Whether the orientation swaps width and height.
 *
 * 5 to 8 are the quarter turns; 1 to 4 are upright, mirrored but upright, upside
 * down and mirrored upside down. The range check is the whole decision, and it is
 * here so no host writes it again.
 */
export function orientationSwapsAxes(orientation: number): boolean {
  const value = exifOrientation(orientation);
  return value >= 5;
}

/** The size the output has for a source size and an orientation. */
export function orientationSize(size: Size, orientation: number): Size {
  const value = exifOrientation(orientation);
  if (orientationSwapsAxes(value)) {
    return { width: size.height, height: size.width };
  }
  return { width: size.width, height: size.height };
}

// The eight cases, as a table rather than as branches: 2 mirrors left to right,
// 3 is a half turn, 4 mirrors top to bottom, 6 and 8 are the quarter turns, and
// 5 and 7 are those turns with a vertical mirror (the two "transpose" cases).
const TRANSFORMS: Readonly<Record<ExifOrientation, OrientationTransform>> = {
  1: { rotation: 0, flipX: false, flipY: false },
  2: { rotation: 0, flipX: true, flipY: false },
  3: { rotation: 180, flipX: false, flipY: false },
  4: { rotation: 0, flipX: false, flipY: true },
  5: { rotation: 90, flipX: false, flipY: true },
  6: { rotation: 90, flipX: false, flipY: false },
  7: { rotation: 270, flipX: false, flipY: true },
  8: { rotation: 270, flipX: false, flipY: false },
};

/** How to turn and mirror a picture so it reads upright. */
export function orientationTransform(orientation: number): OrientationTransform {
  return TRANSFORMS[exifOrientation(orientation)];
}
