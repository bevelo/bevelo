// The vocabulary the manipulation maths shares: a point, a size, a box.
//
// Three files below would otherwise each grow their own copy — the reference kit
// has four spellings of the same rectangle across direct-manipulation, canvas and
// image — and a rectangle that means "left, top, right, bottom" in one file and
// "x, y, width, height" in the next is the bug that a type cannot catch. One
// module names the three shapes and the three primitives they need.
//
// The box is x/y/width/height rather than four edges because that is what a
// host's layout and CSS transform use; a caller that thinks in edges converts
// once, at the boundary, instead of this module converting on every call.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** A position in the space the caller manipulates, usually CSS pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A width and a height, in the caller's units. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A box with its top-left corner at x, y. Width and height are never negative. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Whether every coordinate of a point is a number a layout can use. */
export function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

/** Whether a box is usable: finite, and with no negative side. */
export function isFiniteRect(rect: Rect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    rect.width >= 0 &&
    rect.height >= 0
  );
}

/** The point at the middle of a box — the pivot a pinch or a rotation turns around. */
export function centreOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * The nearest multiple of a grid to a value.
 *
 * A grid of 0, a negative one or a broken one means "no grid": the value is
 * returned untouched rather than snapped to a step of NaN, which would move an
 * element to a position no layout can render. A value exactly halfway between
 * two lines rounds up, which is Math.round's rule and keeps the answer
 * deterministic; a snapped zero is spelled 0 rather than -0.
 */
export function snapTo(value: number, grid: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(grid) || grid <= 0) {
    return value;
  }
  const snapped = Math.round(value / grid) * grid;
  return snapped === 0 ? 0 : snapped;
}

/**
 * The box a point may occupy if its own size has to stay inside an area — the
 * container inset by the element's size, which is what a drag's bounds are.
 *
 * A size larger than the area leaves an empty range (width and height 0) at the
 * area's origin rather than a negative one: an element that cannot fit must not
 * be given a range that runs backwards.
 */
export function insetRect(area: Rect, size: Size): Rect {
  return {
    x: area.x,
    y: area.y,
    width: Math.max(0, area.width - Math.max(0, size.width)),
    height: Math.max(0, area.height - Math.max(0, size.height)),
  };
}