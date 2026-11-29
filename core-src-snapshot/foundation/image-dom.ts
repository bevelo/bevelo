// The one file in the image domain that touches an element: it writes the
// orientation decision onto a canvas — the backing size the turned picture needs
// and, for the host that draws next, the transform to draw it with.
//
// The decision itself is pure (`image-orientation.ts`); this file is the three
// lines that take a source size and an EXIF number and leave a canvas ready. It
// exists separately for the reason the whole foundation does: a module that
// decides and a module that touches the document are two modules, and only the
// second one needs a canvas to test.
//
// It takes the canvas as an argument rather than reaching for a global, so the
// adapter is a function of what it is given.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Size } from "./image-geometry";
import type { ExifOrientation, OrientationTransform } from "./image-orientation";
import { exifOrientation, orientationSize, orientationTransform } from "./image-orientation";

/** A canvas sized for an oriented source. */
export interface OrientedCanvas {
  /** The backing width written onto the canvas. */
  readonly width: number;
  /** The backing height written onto the canvas. */
  readonly height: number;
  /** The orientation the decision was made for. */
  readonly orientation: ExifOrientation;
  /** How the host draws the source into it: translate to the centre, rotate,
   * scale by the flips, draw the source centred. */
  readonly transform: OrientationTransform;
}

function backingSide(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

/**
 * Sizes a canvas for an image that has to be turned upright, and reports the
 * decision.
 *
 * The output is the source's size with the axes swapped for orientations 5 to 8,
 * because those are the quarter turns: sizing the canvas from the source's own
 * width and height is the bug that draws a portrait photo into a squashed
 * landscape canvas.
 *
 * The size is only written when it changes, for the reason the canvas domain
 * gives: assigning a canvas's size clears its bitmap and resets its context even
 * when the number is the value it already had. Both sides are written together
 * when either one moved, because one assignment has already cleared the canvas.
 */
export function applyOrientation(
  canvas: HTMLCanvasElement,
  source: Size,
  orientation: number,
): OrientedCanvas {
  const normalised = exifOrientation(orientation);
  const size = orientationSize(source, normalised);
  const width = backingSide(size.width);
  const height = backingSide(size.height);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return { width, height, orientation: normalised, transform: orientationTransform(normalised) };
}