// Image geometry is a foundation module: fitting, panning and cropping are pure
// functions of sizes and offsets, so the cropper only decides what to show and
// a host can compute a crop without mounting anything.
//
// The cropper's model is assumed here: the image covers its viewport at zoom 1
// (a stylesheet does that with object-fit: cover), so the overflow at zoom Z is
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

function round2(value: number): number {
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
