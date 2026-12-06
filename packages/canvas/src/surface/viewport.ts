// A camera over a canvas larger than its surface: a board, a map, a document
// rendered as pixels. One scale and one offset describe where the world is on
// screen, and every conversion the surface needs — screen to world, world to
// the backing store, the visible rectangle, fit-to-bounds — is a pure function
// of that pair.
//
// The offset is in CSS pixels, measured from the surface's top-left corner to
// the world's origin, and the scale multiplies world units into CSS pixels. That
// ordering (scale, then offset) is what makes a zoom about a point a two-line
// change instead of a matrix: the point under the pointer has a fixed world
// coordinate, and the offset that keeps it there is `anchor - world * scale`.
//
// Backing-store pixels are a separate space. Its ratio is not the device pixel
// ratio a host asked for but the one the size model actually allocated
// (`backing / css`, which is not exactly the requested ratio after rounding);
// using the requested one would drift the drawing away from the CSS layout by a
// fraction of a pixel per screenful. The backing helpers therefore take a
// `CanvasSizing` rather than a number, so a caller cannot pass the wrong ratio
// by accident.
//
// @experimental — may change in any minor release.

import type { Point, Rect, Size } from "@bevelo/runtime";
import type { CanvasSizing } from "./size";

/**
 * Where the world sits on the surface: `offset` is the world origin's position
 * in CSS pixels from the surface's top-left corner, and `scale` is world units
 * per CSS pixel. `scale` is positive; a degenerate camera would make the
 * mapping a division by zero.
 */
export interface Camera {
  readonly scale: number;
  readonly offset: Point;
}

/** The camera that draws world units as CSS pixels, from the surface's corner. */
export const IDENTITY_CAMERA: Camera = { scale: 1, offset: { x: 0, y: 0 } };

/**
 * Keeps a scale inside a range, order-independent.
 *
 * A non-finite scale is the minimum, like the image cropper's zoom: a camera
 * with an infinite scale draws nothing at any finite coordinate, so the honest
 * reading of a broken number is "as far out as allowed". A range whose
 * minimum is above its maximum is read as the pair it meant, not as an empty
 * range.
 */
export function clampScale(scale: number, min: number, max: number): number {
  const lower = Math.min(min, max);
  const upper = Math.max(min, max);
  if (!Number.isFinite(scale)) {
    return lower;
  }
  return Math.min(upper, Math.max(lower, scale));
}

/** A world point's position in CSS pixels on the surface. */
export function worldToScreen(camera: Camera, point: Point): Point {
  return {
    x: point.x * camera.scale + camera.offset.x,
    y: point.y * camera.scale + camera.offset.y,
  };
}

/** A point in CSS pixels on the surface, in world units. */
export function screenToWorld(camera: Camera, point: Point): Point {
  return {
    x: (point.x - camera.offset.x) / camera.scale,
    y: (point.y - camera.offset.y) / camera.scale,
  };
}

/** A world box in CSS pixels. */
export function worldRectToScreen(camera: Camera, rect: Rect): Rect {
  const origin = worldToScreen(camera, { x: rect.x, y: rect.y });
  return {
    x: origin.x,
    y: origin.y,
    width: rect.width * camera.scale,
    height: rect.height * camera.scale,
  };
}

/** A box in CSS pixels, in world units. */
export function screenRectToWorld(camera: Camera, rect: Rect): Rect {
  const origin = screenToWorld(camera, { x: rect.x, y: rect.y });
  return {
    x: origin.x,
    y: origin.y,
    width: rect.width / camera.scale,
    height: rect.height / camera.scale,
  };
}

/** The camera moved by a screen distance, in CSS pixels. */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return camera;
  }
  return { scale: camera.scale, offset: { x: camera.offset.x + dx, y: camera.offset.y + dy } };
}

/**
 * The camera zoomed to a scale with the world point under `anchor` staying under
 * it — the wheel and pinch gesture, and what makes a zoom feel anchored rather
 * than centred.
 *
 * An unusable scale (0, negative, NaN) leaves the camera alone: the alternative
 * is a camera no point can be mapped from, and the gesture that produced it is
 * already over. The anchor is in CSS pixels on the surface.
 */
export function zoomAt(camera: Camera, scale: number, anchor: Point): Camera {
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) {
    return camera;
  }
  if (scale === camera.scale) {
    return camera;
  }
  const world = screenToWorld(camera, anchor);
  return {
    scale,
    offset: { x: anchor.x - world.x * scale, y: anchor.y - world.y * scale },
  };
}

/** How a fit is framed. */
export interface FitOptions {
  /** Screen pixels of breathing room on every side. @defaultValue 0 */
  readonly padding?: number;
  /** The closest the fit may zoom out to. @defaultValue 0.1 */
  readonly minScale?: number;
  /** The furthest the fit may zoom in to; a fit does not magnify. @defaultValue 1 */
  readonly maxScale?: number;
}

/** The defaults a fit uses, in one place so a host can read them. */
export const FIT_DEFAULTS = { padding: 0, minScale: 0.1, maxScale: 1 } as const;

function usablePadding(padding: number | undefined): number {
  return padding !== undefined && Number.isFinite(padding) && padding > 0 ? padding : 0;
}

/**
 * The camera that shows a world box whole and centred in a surface.
 *
 * A box with no width or height is a line or a point — an empty board, a single
 * node — and is fitted as if it were one unit across rather than divided by
 * zero, which is what a "zoom to fit" button needs to stay useful on an empty document.
 *
 * Padding that leaves no room at all falls back to no padding: the padding is
 * an aesthetic, and the box that was asked to be shown outranks it.
 */
export function fitToBounds(
  bounds: Rect,
  surface: Size,
  options?: FitOptions,
): Camera {
  const surfaceWidth = Number.isFinite(surface.width) && surface.width > 0 ? surface.width : 0;
  const surfaceHeight = Number.isFinite(surface.height) && surface.height > 0 ? surface.height : 0;
  const requested = usablePadding(options?.padding);
  const paddingX = requested * 2 < surfaceWidth ? requested : 0;
  const paddingY = requested * 2 < surfaceHeight ? requested : 0;
  const width = Number.isFinite(bounds.width) && bounds.width > 0 ? bounds.width : 1;
  const height = Number.isFinite(bounds.height) && bounds.height > 0 ? bounds.height : 1;
  const raw = Math.min(
    (surfaceWidth - paddingX * 2) / width,
    (surfaceHeight - paddingY * 2) / height,
  );
  const maxScale =
    options?.maxScale !== undefined && Number.isFinite(options.maxScale) && options.maxScale > 0
      ? options.maxScale
      : FIT_DEFAULTS.maxScale;
  const minScale =
    options?.minScale !== undefined && Number.isFinite(options.minScale) && options.minScale > 0
      ? options.minScale
      : FIT_DEFAULTS.minScale;
  const scale = clampScale(raw, Math.min(minScale, maxScale), Math.max(minScale, maxScale));
  const x = Number.isFinite(bounds.x) ? bounds.x : 0;
  const y = Number.isFinite(bounds.y) ? bounds.y : 0;
  return {
    scale,
    offset: {
      x: surfaceWidth / 2 - (x + width / 2) * scale,
      y: surfaceHeight / 2 - (y + height / 2) * scale,
    },
  };
}

/** Options for {@link clampCameraToBounds}. */
export interface ClampCameraOptions extends FitOptions {
  /** Whether zooming out past fit-to-bounds is permitted. Defaults to false. */
  readonly allowZoomOut?: boolean | undefined;
}

/**
 * Clamps a camera's scale and offset so the surface remains framed within `bounds`
 * (centering an axis whenever the scaled bounds fit inside the padded viewport).
 */
export function clampCameraToBounds(
  camera: Camera,
  bounds: Rect,
  surface: Size,
  options?: ClampCameraOptions,
): Camera {
  if (
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    !(bounds.width > 0) ||
    !(bounds.height > 0) ||
    !Number.isFinite(surface.width) ||
    !Number.isFinite(surface.height) ||
    !(surface.width > 0) ||
    !(surface.height > 0)
  ) {
    return camera;
  }
  const pad = usablePadding(options?.padding);
  const padX = pad * 2 < surface.width ? pad : 0;
  const padY = pad * 2 < surface.height ? pad : 0;
  const availW = Math.max(0, surface.width - padX * 2);
  const availH = Math.max(0, surface.height - padY * 2);
  const fitScale = Math.min(availW / bounds.width, availH / bounds.height);
  const cfgMin =
    options?.minScale !== undefined && Number.isFinite(options.minScale) && options.minScale > 0
      ? options.minScale
      : FIT_DEFAULTS.minScale;
  const cfgMax =
    options?.maxScale !== undefined && Number.isFinite(options.maxScale) && options.maxScale > 0
      ? options.maxScale
      : 4;
  const minScale = options?.allowZoomOut ? cfgMin : Math.max(cfgMin, fitScale);
  const maxScale = Math.max(minScale, cfgMax);
  const scale = clampScale(camera.scale, minScale, maxScale);
  const base =
    scale === camera.scale
      ? camera
      : zoomAt(camera, scale, { x: surface.width / 2, y: surface.height / 2 });

  const scaledW = bounds.width * scale;
  const ox =
    scaledW <= availW
      ? surface.width / 2 - (bounds.x + bounds.width / 2) * scale
      : Math.min(
          padX - bounds.x * scale,
          Math.max(surface.width - padX - (bounds.x + bounds.width) * scale, base.offset.x),
        );

  const scaledH = bounds.height * scale;
  const oy =
    scaledH <= availH
      ? surface.height / 2 - (bounds.y + bounds.height / 2) * scale
      : Math.min(
          padY - bounds.y * scale,
          Math.max(surface.height - padY - (bounds.y + bounds.height) * scale, base.offset.y),
        );

  return { scale, offset: { x: ox, y: oy } };
}

/** The part of the world on screen, in world units. */
export function visibleWorldRect(camera: Camera, surface: Size): Rect {
  const scale = Number.isFinite(camera.scale) && camera.scale > 0 ? camera.scale : 1;
  const width = Number.isFinite(surface.width) && surface.width > 0 ? surface.width : 0;
  const height = Number.isFinite(surface.height) && surface.height > 0 ? surface.height : 0;
  return {
    // Written as a subtraction so a zero offset stays +0 rather than -0, which a
    // caller comparing rects with Object.is would see as a different rect.
    x: (0 - camera.offset.x) / scale,
    y: (0 - camera.offset.y) / scale,
    width: width / scale,
    height: height / scale,
  };
}

/**
 * A point in CSS pixels on the surface, in backing-store pixels.
 *
 * The mapping is per axis because the size model rounds each axis on its own: a
 * surface whose CSS size and backing size disagree by a fraction on one axis and
 * not the other must not be drawn as if the ratios were equal.
 */
export function cssToBacking(point: Point, sizing: CanvasSizing): Point {
  return { x: point.x * sizing.scaleX, y: point.y * sizing.scaleY };
}

/** A backing-store point in CSS pixels on the surface. */
export function backingToCss(point: Point, sizing: CanvasSizing): Point {
  return {
    x: sizing.scaleX > 0 ? point.x / sizing.scaleX : 0,
    y: sizing.scaleY > 0 ? point.y / sizing.scaleY : 0,
  };
}

/** A box in CSS pixels, in backing-store pixels. */
export function cssRectToBacking(rect: Rect, sizing: CanvasSizing): Rect {
  const origin = cssToBacking({ x: rect.x, y: rect.y }, sizing);
  return {
    x: origin.x,
    y: origin.y,
    width: rect.width * sizing.scaleX,
    height: rect.height * sizing.scaleY,
  };
}

/** A box in backing-store pixels, in CSS pixels. */
export function backingRectToCss(rect: Rect, sizing: CanvasSizing): Rect {
  const origin = backingToCss({ x: rect.x, y: rect.y }, sizing);
  return {
    x: origin.x,
    y: origin.y,
    width: sizing.scaleX > 0 ? rect.width / sizing.scaleX : 0,
    height: sizing.scaleY > 0 ? rect.height / sizing.scaleY : 0,
  };
}

/** A world point, in backing-store pixels — the coordinate a context hands to
 * `moveTo` when the camera is applied to the transform. */
export function worldToBacking(camera: Camera, point: Point, sizing: CanvasSizing): Point {
  return cssToBacking(worldToScreen(camera, point), sizing);
}

/** A backing-store point, in world units. */
export function backingToWorld(point: Point, camera: Camera, sizing: CanvasSizing): Point {
  return screenToWorld(camera, backingToCss(point, sizing));
}

/**
 * The matrix a 2D context draws with for this camera and sizing, in the order
 * `setTransform(a, b, c, d, e, f)` takes. A host that draws in world units writes
 * it once per frame instead of multiplying every coordinate by hand.
 */
export function cameraMatrix(
  camera: Camera,
  sizing: CanvasSizing,
): readonly [number, number, number, number, number, number] {
  const a = camera.scale * sizing.scaleX;
  const d = camera.scale * sizing.scaleY;
  return [a, 0, 0, d, camera.offset.x * sizing.scaleX, camera.offset.y * sizing.scaleY];
}