// Scrollbars for an infinite board: the thumb is the camera, and the camera is the thumb.
//
// Everything here is a pure function. It takes the camera, the surface size and the content box, and
// returns where the tracks and thumbs sit in CSS pixels, and the offset a drag or a track press asks for.
// The overlay (scrollbar-overlay.tsx) paints the result and the camera example writes the offset, so
// nothing in this file touches the DOM or the engine.
//
// The scroll range is not the image model's clamp. A cover fit clamps an offset so a picture still
// fills its frame. A board has no edge, so the window here may start one screen before the content and
// may end at the content's far edge: the range is the content grown by one screen on each side.

import { screenToWorld } from "@bevelo/canvas";
import type { Camera, Point, Rect, SurfaceSize } from "@bevelo/canvas";

/** The thickness of a bar, in CSS pixels. */
export const SCROLLBAR_THICKNESS_PX = 8;

/** The gap between a bar and the edge of the surface, in CSS pixels. */
export const SCROLLBAR_INSET_PX = 2;

/** The shortest thumb, in CSS pixels, so a very long board still leaves something to grab. */
export const SCROLLBAR_MIN_THUMB_PX = 24;

/** One bar. `track` and `thumb` are in CSS pixels; the rest is in world units. */
export interface ScrollAxis {
  readonly axis: "x" | "y";
  readonly track: Rect;
  readonly thumb: Rect;
  /** The window's start when the thumb is at the near end of its track. */
  readonly min: number;
  /** The window's start when the thumb is at the far end of its track. */
  readonly max: number;
  /** The visible window's size: one screen. A press on the track moves the window by this much. */
  readonly page: number;
}

/** The bars on a surface. An axis is absent when the content fits the window on that axis. */
export interface ScrollbarLayout {
  readonly x?: ScrollAxis | undefined;
  readonly y?: ScrollAxis | undefined;
}

/** What the layout is computed from. */
export interface ScrollbarInput {
  readonly camera: Camera;
  readonly surface: SurfaceSize;
  readonly content: Rect | undefined;
}

/** Where a press landed: on a thumb (drag it) or on the empty track (page toward it). */
export interface ScrollbarHit {
  readonly axis: "x" | "y";
  readonly part: "thumb" | "track";
}

/** A box is usable when its four numbers are finite and its sides are not negative. */
function usableBox(box: Rect): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width >= 0 &&
    box.height >= 0
  );
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The start and length of a rect along one axis. */
function along(rect: Rect, axis: "x" | "y"): { readonly start: number; readonly size: number } {
  return axis === "x" ? { start: rect.x, size: rect.width } : { start: rect.y, size: rect.height };
}

/**
 * The layout for one axis, or `undefined` when its track would have no length.
 *
 * `origin` is the window's start on this axis, in world units. `corner` is the length the bar gives up
 * so the two bars stop short of their shared corner.
 */
function axisLayout(
  axis: "x" | "y",
  surface: SurfaceSize,
  content: Rect,
  page: number,
  origin: number,
  corner: number,
): ScrollAxis | undefined {
  const across = axis === "x" ? surface.width : surface.height;
  const length = across - SCROLLBAR_INSET_PX * 2 - corner;
  if (!(length > 0)) return undefined;

  const start = axis === "x" ? content.x : content.y;
  const size = axis === "x" ? content.width : content.height;
  const min = start - page;
  const max = start + size;
  // The thumb's share of the track is the window's share of the whole scroll range.
  const thumbLength = Math.min(length, Math.max(SCROLLBAR_MIN_THUMB_PX, (length * page) / (size + page * 2)));
  const travel = length - thumbLength;
  // Where the window's start sits in its range, pinned to the track when the camera is past either end.
  const offset = clamp((origin - min) / (max - min), 0, 1) * travel;
  const thickness = SCROLLBAR_THICKNESS_PX;

  if (axis === "x") {
    const track: Rect = {
      x: SCROLLBAR_INSET_PX,
      y: surface.height - SCROLLBAR_INSET_PX - thickness,
      width: length,
      height: thickness,
    };
    const thumb: Rect = { x: track.x + offset, y: track.y, width: thumbLength, height: thickness };
    return { axis, track, thumb, min, max, page };
  }
  const track: Rect = {
    x: surface.width - SCROLLBAR_INSET_PX - thickness,
    y: SCROLLBAR_INSET_PX,
    width: thickness,
    height: length,
  };
  const thumb: Rect = { x: track.x, y: track.y + offset, width: thickness, height: thumbLength };
  return { axis, track, thumb, min, max, page };
}

/**
 * The bars for a camera, a surface and a content box.
 *
 * Empty when the input cannot be drawn: a scale that is not finite and positive, a surface with a side
 * that is not finite and positive, or no usable content box. An axis is shown only when the content is
 * wider (or taller) than one screen on that axis.
 */
export function scrollbarLayout(input: ScrollbarInput): ScrollbarLayout {
  const { camera, surface, content } = input;
  if (!Number.isFinite(camera.scale) || camera.scale <= 0) return {};
  if (!Number.isFinite(surface.width) || !Number.isFinite(surface.height)) return {};
  if (surface.width <= 0 || surface.height <= 0) return {};
  if (content === undefined || !usableBox(content)) return {};

  const pageX = surface.width / camera.scale;
  const pageY = surface.height / camera.scale;
  const showX = content.width > pageX;
  const showY = content.height > pageY;
  // With both bars showing, each one stops short of the corner they share.
  const corner = showX && showY ? SCROLLBAR_THICKNESS_PX + SCROLLBAR_INSET_PX : 0;
  const origin = screenToWorld(camera, { x: 0, y: 0 });
  return {
    x: showX ? axisLayout("x", surface, content, pageX, origin.x, corner) : undefined,
    y: showY ? axisLayout("y", surface, content, pageY, origin.y, corner) : undefined,
  };
}

function inside(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height;
}

/** Which bar part a press landed on, or `undefined` for a press on the board. A thumb wins over its track. */
export function scrollbarHit(layout: ScrollbarLayout, point: Point): ScrollbarHit | undefined {
  for (const bar of [layout.x, layout.y]) {
    if (bar === undefined) continue;
    if (inside(bar.thumb, point)) return { axis: bar.axis, part: "thumb" };
    if (inside(bar.track, point)) return { axis: bar.axis, part: "track" };
  }
  return undefined;
}

/**
 * The offset for a thumb held at `grab` and now at `pointer`.
 *
 * `grab` is the pointer's distance from the thumb's start when the drag began, in CSS pixels, so the
 * thumb does not jump to the pointer. The thumb's start is clamped to its track and mapped linearly back
 * to the window's start. A bar with no travel does not move the board.
 */
export function dragOffset(
  layout: ScrollbarLayout,
  camera: Camera,
  axis: "x" | "y",
  grab: number,
  pointer: number,
): Point {
  const bar = layout[axis];
  if (bar === undefined) return { x: camera.offset.x, y: camera.offset.y };
  const track = along(bar.track, axis);
  const thumb = along(bar.thumb, axis);
  const travel = track.size - thumb.size;
  if (!(travel > 0)) return { x: camera.offset.x, y: camera.offset.y };
  const thumbStart = clamp(pointer - grab, track.start, track.start + travel);
  const start = bar.min + ((thumbStart - track.start) / travel) * (bar.max - bar.min);
  return axis === "x"
    ? { x: -start * camera.scale, y: camera.offset.y }
    : { x: camera.offset.x, y: -start * camera.scale };
}

/**
 * The offset after a press on the empty track: one screen toward the pointer.
 *
 * The window's start moves by one page toward the press, then is clamped to the bar's range.
 */
export function pageOffset(layout: ScrollbarLayout, camera: Camera, axis: "x" | "y", pointer: number): Point {
  const bar = layout[axis];
  if (bar === undefined) return { x: camera.offset.x, y: camera.offset.y };
  const current = screenToWorld(camera, { x: 0, y: 0 });
  const thumbStart = along(bar.thumb, axis).start;
  const step = pointer < thumbStart ? -bar.page : bar.page;
  const start = clamp((axis === "x" ? current.x : current.y) + step, bar.min, bar.max);
  return axis === "x"
    ? { x: -start * camera.scale, y: camera.offset.y }
    : { x: camera.offset.x, y: -start * camera.scale };
}

/**
 * The union of boxes, or `undefined` when there are none.
 *
 * The host's content range: every element's bounds, merged. A board that changes calls this again on
 * each change and keeps the result; a board that never changes calls it once.
 */
export function unionOf(boxes: Iterable<Rect>): Rect | undefined {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  if (!(right >= left)) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}
