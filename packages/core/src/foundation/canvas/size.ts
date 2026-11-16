// The size a canvas surface is drawn at: what the element occupies in CSS
// pixels, the device pixel ratio it is drawn at, and the integer backing store
// that follows.
//
// It is a model rather than a multiplication because two details decide whether
// a drawing is sharp:
//
// 1. The backing store is whole device pixels, so it is rounded up from
//    `css * ratio` and the ratio a context must scale by is the *rounded* one
//    (`backing / css`), not the one that was requested. A caller that scales by
//    the requested ratio draws a fraction of a pixel past the right and bottom
//    edges whenever the round went the other way, which is the half-pixel seam
//    that makes a line look bold on one side.
// 2. A ratio the browser cannot allocate is reduced *before* the canvas fails.
//    Chromium and WebKit refuse a backing store past a side limit or an area
//    limit, and a canvas that exceeded them silently stops accepting draw calls.
//    A host that zooms into a huge board at dpr 3 would hit that without ever
//    asking for it, so the ratio is capped by the largest side it may produce.
//    It is capped once, for both axes: capping each axis at the limit would
//    stretch the picture instead of lowering its resolution.
//
// A zero-sized element is a real answer (the surface is hidden or collapsed),
// so it produces a zero backing store rather than the minimum of one pixel: a
// context allocated for nothing is worse than no context.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Size } from "../direct-manipulation/geometry";

/**
 * The largest backing size the model will ask for by default: 16,384 device
 * pixels per side — WebKit's per-side limit, and the point at which a square
 * canvas reaches Chromium's total-area limit (16,384² pixels). A surface at or
 * under it allocates in every browser that draws; a host that draws further can
 * cap tighter through `maxSide`.
 */
export const MAX_BACKING_SIDE = 16_384;

/** What a surface is measured at. */
export interface CanvasSizing {
  /** The element's size in CSS pixels, with unusable sides read as 0. */
  readonly css: Size;
  /** The ratio actually used, after the cap; never 0. */
  readonly dpr: number;
  /** The backing store, in whole device pixels. */
  readonly backing: Size;
  /** `backing.width / css.width` — the x scale a 2D context draws with. 0 when
   * there is no CSS width to draw into. */
  readonly scaleX: number;
  /** `backing.height / css.height` — the y scale a 2D context draws with. 0
   * when there is no CSS height to draw into. */
  readonly scaleY: number;
}

/** How a host may narrow the size model. */
export interface CanvasSizingOptions {
  /**
   * The largest side the backing store may have. Pass `Infinity` to opt out;
   * an unusable number keeps the default.
   */
  readonly maxSide?: number;
}

function usableSide(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function sideLimit(value: number | undefined): number {
  if (value === undefined) {
    return MAX_BACKING_SIDE;
  }
  // A negative or broken limit is a mistake, and the default is the safe reading
  // of it; Infinity is the caller saying "no limit" and is kept.
  return value > 0 && !Number.isNaN(value) ? value : MAX_BACKING_SIDE;
}

function backingSide(cssSide: number, ratio: number): number {
  if (cssSide === 0) {
    return 0;
  }
  // Math.round, not floor: at dpr 2 a 100.5 CSS pixel box is 201 device pixels,
  // and flooring it would leave a column of the element unpainted.
  return Math.max(1, Math.round(cssSide * ratio));
}

/**
 * The device pixel ratio a surface draws at. A browser reports 0 while a page is
 * printed or a tab is being snapshotted, and a host may pass a value read before
 * layout; neither is a scale a transform can use, so both read as 1.
 */
export function usableDpr(dpr: number): number {
  return Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

/**
 * The size model for a CSS size and a device pixel ratio.
 *
 * The cap is applied to the ratio and the ratio is clamped at the requested
 * value, never raised: asking for dpr 1 on a small box must not draw it at 2.
 */
export function canvasSizing(
  css: Size,
  dpr: number,
  options?: CanvasSizingOptions,
): CanvasSizing {
  const width = usableSide(css.width);
  const height = usableSide(css.height);
  const requested = usableDpr(dpr);
  const maxSide = sideLimit(options?.maxSide);
  let ratio = requested;
  if (Number.isFinite(maxSide)) {
    if (width > 0) {
      ratio = Math.min(ratio, maxSide / width);
    }
    if (height > 0) {
      ratio = Math.min(ratio, maxSide / height);
    }
  }
  const backing = { width: backingSide(width, ratio), height: backingSide(height, ratio) };
  return {
    css: { width, height },
    dpr: ratio,
    backing,
    scaleX: width > 0 ? backing.width / width : 0,
    scaleY: height > 0 ? backing.height / height : 0,
  };
}

/** Whether a surface has anything to paint: both CSS sides are usable. */
export function isPaintable(sizing: CanvasSizing): boolean {
  return sizing.css.width > 0 && sizing.css.height > 0;
}

/**
 * Whether two sizings describe the same backing store.
 *
 * This is the question a caller asks before writing `canvas.width`: assigning a
 * canvas's size resets its context (transform, clip, fill style) and clears the
 * bitmap even when the number is unchanged, so a repaint loop that writes every
 * frame pays for a full clear it did not need.
 */
export function backingChanged(previous: CanvasSizing, next: CanvasSizing): boolean {
  return (
    previous.backing.width !== next.backing.width ||
    previous.backing.height !== next.backing.height
  );
}

/** Whether two sizings are identical, transform included. */
export function sameSizing(previous: CanvasSizing, next: CanvasSizing): boolean {
  return (
    !backingChanged(previous, next) &&
    previous.css.width === next.css.width &&
    previous.css.height === next.css.height &&
    previous.scaleX === next.scaleX &&
    previous.scaleY === next.scaleY &&
    previous.dpr === next.dpr
  );
}
