// Resize geometry: eight handles, kept aspect, resizing from the centre, scaling a selection, and
// resizing a turned box along its own axes. Pure functions; the select tool owns the gesture.
//
// A handle names the edges it moves: "e" moves the right edge, "nw" the left and top edges. The
// edge opposite a moving edge stays where it is, unless the resize is from the centre, in which case
// the centre stays and both edges move. A moving edge never crosses the fixed one: it stops at the
// minimum size instead of flipping, so the gesture is predictable at every pointer position.
//
// @experimental — follows the tool layer; may change in any minor release.

import type { Point, Rect } from "@ui-kit/core";

/** The eight handles: four corners and four edge midpoints. */
export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** The handles in draw and hit-test order: corners first, so a corner wins where they are close. */
export const RESIZE_HANDLES: readonly ResizeHandle[] = ["nw", "ne", "sw", "se", "n", "e", "s", "w"];

/** Whether a handle is a corner. */
export function isCorner(handle: ResizeHandle): boolean {
  return handle.length === 2;
}

/** The point of a handle on an axis-aligned box. */
export function handlePoint(box: Rect, handle: ResizeHandle): Point {
  const x = handle.includes("w") ? box.x : handle.includes("e") ? box.x + box.width : box.x + box.width / 2;
  const y = handle.includes("n") ? box.y : handle.includes("s") ? box.y + box.height : box.y + box.height / 2;
  return { x, y };
}

/** A turned box: its centre, its unturned size, and its angle. */
export interface TurnedFrame {
  readonly centre: Point;
  readonly width: number;
  readonly height: number;
}

function rotate(point: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/** The world point of a handle on a turned frame. */
export function turnedHandlePoint(frame: TurnedFrame, angle: number, handle: ResizeHandle): Point {
  const local = handlePoint({ x: -frame.width / 2, y: -frame.height / 2, width: frame.width, height: frame.height }, handle);
  const turned = rotate(local, angle);
  return { x: frame.centre.x + turned.x, y: frame.centre.y + turned.y };
}

/** How a resize is constrained. */
export interface ResizeOptions {
  /** The smallest width and height, in the box's units. */
  readonly min: number;
  /** Keep the width-to-height ratio. */
  readonly keepAspect?: boolean;
  /** Keep the centre where it is and move both opposite edges. */
  readonly fromCentre?: boolean;
}

/** The box a handle drag to `pointer` produces from `origin`. */
export function resizeBox(origin: Rect, handle: ResizeHandle, pointer: Point, options: ResizeOptions): Rect {
  const { min } = options;
  const left = origin.x;
  const top = origin.y;
  const right = origin.x + origin.width;
  const bottom = origin.y + origin.height;
  const cx = left + origin.width / 2;
  const cy = top + origin.height / 2;
  const movesX = handle.includes("e") || handle.includes("w");
  const movesY = handle.includes("n") || handle.includes("s");

  // The new extent along each axis, before the aspect rule.
  let width = origin.width;
  let height = origin.height;
  if (movesX) {
    if (options.fromCentre === true) {
      const half = handle.includes("e") ? pointer.x - cx : cx - pointer.x;
      width = Math.max(min, half * 2);
    } else {
      width = Math.max(min, handle.includes("e") ? pointer.x - left : right - pointer.x);
    }
  }
  if (movesY) {
    if (options.fromCentre === true) {
      const half = handle.includes("s") ? pointer.y - cy : cy - pointer.y;
      height = Math.max(min, half * 2);
    } else {
      height = Math.max(min, handle.includes("s") ? pointer.y - top : bottom - pointer.y);
    }
  }

  if (options.keepAspect === true && origin.width > 0 && origin.height > 0) {
    const sx = width / origin.width;
    const sy = height / origin.height;
    // A corner follows the axis the pointer moved further; an edge drives the scale on its own axis.
    const scale = movesX && movesY ? Math.max(sx, sy) : movesX ? sx : sy;
    const floor = Math.max(min / origin.width, min / origin.height);
    const s = Math.max(scale, floor);
    width = origin.width * s;
    height = origin.height * s;
  }

  // Place the box: from the centre, or against the fixed edges. An axis the handle does not move,
  // but which the aspect rule resized, stays centred on its old centre line.
  let x: number;
  let y: number;
  if (options.fromCentre === true || !movesX) x = cx - width / 2;
  else x = handle.includes("e") ? left : right - width;
  if (options.fromCentre === true || !movesY) y = cy - height / 2;
  else y = handle.includes("s") ? top : bottom - height;
  return { x, y, width, height };
}

/** Maps a box inside `from` to the same place inside `to`: a selection's members follow its box. */
export function scaleInto(box: Rect, from: Rect, to: Rect): Rect {
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  return {
    x: to.x + (box.x - from.x) * sx,
    y: to.y + (box.y - from.y) * sy,
    width: box.width * sx,
    height: box.height * sy,
  };
}

/** Moves a box's centre the way `scaleInto` would, keeping its size: for members that cannot scale. */
export function moveCentreInto(box: Rect, from: Rect, to: Rect): Rect {
  const scaled = scaleInto(box, from, to);
  const cx = scaled.x + scaled.width / 2;
  const cy = scaled.y + scaled.height / 2;
  return { x: cx - box.width / 2, y: cy - box.height / 2, width: box.width, height: box.height };
}

/** Resizes a turned frame by a handle, in the frame's own axes. */
export function resizeTurned(frame: TurnedFrame, angle: number, handle: ResizeHandle, pointer: Point, options: ResizeOptions): TurnedFrame {
  const local = rotate({ x: pointer.x - frame.centre.x, y: pointer.y - frame.centre.y }, -angle);
  const box = resizeBox({ x: -frame.width / 2, y: -frame.height / 2, width: frame.width, height: frame.height }, handle, local, options);
  const shift = rotate({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, angle);
  return { centre: { x: frame.centre.x + shift.x, y: frame.centre.y + shift.y }, width: box.width, height: box.height };
}
