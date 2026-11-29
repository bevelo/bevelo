// Image geometry is a foundation module: fitting, panning and cropping are pure
// functions of sizes and offsets, so the cropper only decides what to show and
// a host can compute a crop without mounting anything.
//
// The cropper's model is assumed here: the image covers its viewport at zoom 1
// (a stylesheet does that with object-fit: cover), so the overflow at zoom Z is
// viewport * (Z - 1) and the image can move by at most half of it. That is what
// keeps a pan from revealing the empty page behind the photograph.
//
// Five modules carry this surface, and this file is where a host reaches them:
//
//   image-geometry.ts     sizes, offsets, the crop rectangle and the clamps
//                         (@stable — they shipped before the completion)
//   image-crop.ts         cover maths, the zoom range, a pointer-anchored zoom
//                         and the crop in the source's own pixels (@experimental)
//   image-srcset.ts       choosing a candidate width for a display and a ratio
//                         (@experimental)
//   image-orientation.ts  EXIF 1-8 as a decision: which way the picture is turned
//                         and which way it is mirrored (@experimental)
//   image-dom.ts          the one file that writes the decision onto a canvas
//                         (@experimental)
//
// The completion modules are re-exported here so the module a component already
// imports keeps publishing one image surface. Nothing in core imports them yet,
// which is why they are still @experimental.
//
// @stable — follows semver.

import type { Size } from "./image-geometry";
import { round2 } from "./image-geometry";

/** The geometry lives in a file of its own so the completions can read it
 * without a cycle. The names are published from here, exactly as before. */
export { clampOffset, clampZoom, computeCrop, maxOffset } from "./image-geometry";
export type { CropRect, Offset, Size } from "./image-geometry";

/** Width divided by height; 0 when the height is not a usable positive number,
 * because a division by zero has no aspect to report. */
export function aspectRatio(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height <= 0) {
    return 0;
  }
  return width / height;
}

/** Scales a size by a factor, rounded to the pixel precision a layout shows.
 * A negative or non-finite factor is empty rather than a mirrored picture. */
export function scaleBy(factor: number, base: Size): Size {
  if (
    !Number.isFinite(factor) ||
    factor < 0 ||
    !Number.isFinite(base.width) ||
    !Number.isFinite(base.height) ||
    base.width < 0 ||
    base.height < 0
  ) {
    return { width: 0, height: 0 };
  }
  return { width: round2(base.width * factor), height: round2(base.height * factor) };
}

/**
 * The largest size of `source`'s aspect that fits inside `frame` — the maths
 * behind object-fit: contain, and the reason a thumbnail of an arbitrary photo
 * can be laid out before the image loads.
 *
 * It never crops and never distorts, which means it may scale up when the frame
 * is larger than the source; "fit" is about the frame, not about refusing to
 * enlarge. A degenerate source or frame is an empty box rather than a division
 * by zero.
 */
export function fitContain(source: Size, frame: Size): Size {
  if (
    !(source.width > 0) ||
    !(source.height > 0) ||
    !(frame.width > 0) ||
    !(frame.height > 0)
  ) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(frame.width / source.width, frame.height / source.height);
  return scaleBy(scale, source);
}

function base64Bytes(payload: string): number {
  const clean = payload.replace(/\s+/g, "");
  if (clean === "" || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    return 0;
  }
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function percentEncodedBytes(payload: string): number {
  let bytes = 0;
  for (let index = 0; index < payload.length; ) {
    if (payload[index] === "%" && /^[0-9a-f]{2}$/i.test(payload.slice(index + 1, index + 3))) {
      bytes += 1;
      index += 3;
      continue;
    }
    const code = payload.codePointAt(index) ?? 0;
    const width = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    bytes += width;
    index += code > 0xffff ? 2 : 1;
  }
  return bytes;
}

/**
 * The number of bytes a data URL decodes to, without decoding it.
 *
 * This is the size check a file picker needs for a pasted image: a data URL's
 * length is in base64 characters, not bytes, so comparing it to a byte budget
 * would over-count by a third and reject files that fit. Both base64 and
 * percent-encoded payloads are counted; anything that is not a data URL has no
 * decodable bytes and reports 0.
 */
export function dataUrlBytes(dataUrl: string): number {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    return 0;
  }
  const comma = dataUrl.indexOf(",");
  if (comma === -1) {
    return 0;
  }
  const meta = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  if (/;base64/i.test(meta)) {
    return base64Bytes(payload);
  }
  return percentEncodedBytes(payload);
}

// The completion: the covering maths, a pointer-anchored zoom, the crop in the
// source's own pixels, srcset width selection and EXIF orientation. All
// @experimental until a component ships on them; the adapter that writes the
// orientation onto a canvas is the last export.
export { coverScale, coverSize, cropSourceRect, zoomAtPointer, zoomRange } from "./image-crop";
export type { CropSourceInput, PointerZoom, ZoomRange } from "./image-crop";

export { selectSrcsetWidth } from "./image-srcset";
export type { SrcsetWidthsInput } from "./image-srcset";

export {
  EXIF_ORIENTATIONS,
  exifOrientation,
  orientationSize,
  orientationSwapsAxes,
  orientationTransform,
} from "./image-orientation";
export type { ExifOrientation, OrientationTransform } from "./image-orientation";

export { applyOrientation } from "./image-dom";
export type { OrientedCanvas } from "./image-dom";
