// Resizing a box by one of its eight grips: a cropper's frame, a dashboard
// widget, a window, a shape on a canvas. The reference kit folds this maths, the
// pointer session that feeds it and the announcement it makes into one primitive;
// here it is a function over a start box, a grip and a delta, so a component can
// ask what a gesture would produce without starting one.
//
// The one rule that makes the arithmetic non-obvious: **the edge or corner the
// grip does not touch never moves**. A west grip changes the left edge and the
// right edge is the anchor; when the drag asks for a width below the minimum, the
// size clamps and the box stops growing, with its right edge exactly where it
// was. The tempting alternative — clamping the size and re-centring the box — is
// what makes a cropper's frame drift across the photograph when the user drags
// past the minimum.
//
// Aspect lock bends that rule in one place. An edge grip (n, s, e, w) changes one
// dimension, so keeping the ratio has to change the other one too; it does so
// about the box's middle, which leaves the ratio true and the box centred where
// the user left it. The rejected alternative anchors the opposite edge in both
// axes, which walks the whole box across the surface during a vertical drag.
//
// The limits are honoured from the floor outwards: the minimum size is a floor (a
// grip smaller than it cannot be grabbed), and the maximum and the container can
// only take away room the floor does not need. Where the limits cannot all hold —
// a maximum below the minimum, or a container narrower than the floor — the move
// is refused under an aspect lock (the two axes are one decision there) and the
// affected axis keeps its size without one, because clamping to a number that
// makes the box worse than it was reads as a broken grip.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { isFinitePoint, isFiniteRect, snapTo } from "./geometry";
import { handleEdges, isResizeHandle } from "./handles";
import type { HandleEdges, ResizeHandle } from "./handles";
import type { Point, Rect, Size } from "./geometry";

/** What a resize may not exceed, and how it behaves on the way there. */
export interface ResizeLimits {
  /** The smallest the box gets; a missing or broken size means no floor. */
  readonly min?: Size;
  /** The largest the box gets; a missing or broken size means no ceiling. */
  readonly max?: Size;
  /**
   * Width over height, kept while the box resizes. Only a finite positive ratio
   * is honoured: 0 would mean "no width", and a negative one has no direction.
   */
  readonly aspect?: number;
  /** Snaps the edge being dragged to multiples of this. 0 or a broken value means no grid. */
  readonly grid?: number;
  /** The area the box stays inside, by keeping the edges that grow from leaving it. */
  readonly bounds?: Rect;
}

/** A pair of rooms, in the units of the box. */
interface Room {
  readonly x: number;
  readonly y: number;
}

/** A size that can be used, or undefined: a negative or broken limit is no limit. */
function sizeOr(size: Size | undefined): Size | undefined {
  if (size === undefined) {
    return undefined;
  }
  if (
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width < 0 ||
    size.height < 0
  ) {
    return undefined;
  }
  return size;
}

/**
 * How far the box may grow from each anchor before it leaves its container.
 *
 * The three cases are the three ways an axis can change: the west or north grip
 * grows towards the container's origin from the far edge, the east or south grip
 * grows away from the near edge, and an axis the grip does not touch (which sets
 * the other side through the aspect lock) grows both ways from the middle, so the
 * room is twice the distance to the nearer wall.
 *
 * A box already outside its container keeps the room its current size gives it
 * rather than being squashed on the first pointer move: the container is a frame,
 * and a frame that is smaller than its contents is a layout bug the resize should
 * not try to fix mid-gesture.
 */
function roomOf(start: Rect, edges: HandleEdges, bounds: Rect | undefined): Room {
  if (bounds === undefined || !isFiniteRect(bounds)) {
    return { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY };
  }
  const startRight = start.x + start.width;
  const startBottom = start.y + start.height;
  const centreX = start.x + start.width / 2;
  const centreY = start.y + start.height / 2;
  const x = edges.west
    ? startRight - bounds.x
    : edges.east
      ? bounds.x + bounds.width - start.x
      : 2 * Math.min(centreX - bounds.x, bounds.x + bounds.width - centreX);
  const y = edges.north
    ? startBottom - bounds.y
    : edges.south
      ? bounds.y + bounds.height - start.y
      : 2 * Math.min(centreY - bounds.y, bounds.y + bounds.height - centreY);
  return { x: Math.max(start.width, x), y: Math.max(start.height, y) };
}

/**
 * Whether the width or the height drives an aspect-locked resize.
 *
 * The relative change decides, not the raw one: on a 2000×100 banner a 30px
 * vertical drag is a 30% change of the height and a 1.5% change of the width, and
 * the user's intent is the vertical one. Raw pixels would read that drag as
 * horizontal and ignore the pointer. A box with a collapsed axis has no relative
 * change to compare, so it falls back to pixels, and a box collapsed in both is
 * width-driven so the answer is at least deterministic.
 */
function widthDrives(start: Rect, width: number, height: number): boolean {
  const changeX = Math.abs(width - start.width);
  const changeY = Math.abs(height - start.height);
  if (start.width <= 0 && start.height <= 0) {
    return changeX >= changeY;
  }
  if (start.height <= 0) {
    return true;
  }
  if (start.width <= 0) {
    return false;
  }
  return changeX / start.width >= changeY / start.height;
}

/**
 * The box a grip makes when it moves by a delta, within the limits.
 *
 * Nothing here is rounded: a drag applies this on every pointer move, and rounding
 * each frame would accumulate. A caller that needs whole pixels rounds the final
 * box once, when it writes the state.
 *
 * A broken delta, a broken start box or a name that is not a grip answers the
 * start box unchanged: a resize must fail closed, because the alternative is a
 * box at NaN that no layout can render and no undo step can restore.
 */
export function resizeRect(
  start: Rect,
  handle: ResizeHandle,
  delta: Point,
  limits: ResizeLimits = {},
): Rect {
  if (!isFiniteRect(start) || !isFinitePoint(delta) || !isResizeHandle(handle)) {
    return start;
  }
  const edges = handleEdges(handle);
  const startRight = start.x + start.width;
  const startBottom = start.y + start.height;
  const grid = limits.grid ?? 0;
  // The grid snaps the edge under the pointer, not the size: the anchor stays
  // exactly where it is, so a resize activated mid-press can only move the edge
  // the user is dragging. A box whose start edges are off-grid stays off-grid on
  // the edges it is not touching, which is the only self-consistent behaviour.
  const snapEdge = (value: number): number => snapTo(value, grid);
  const westEdge = snapEdge(start.x + delta.x);
  const eastEdge = snapEdge(startRight + delta.x);
  const northEdge = snapEdge(start.y + delta.y);
  const southEdge = snapEdge(startBottom + delta.y);

  let width = edges.west
    ? startRight - westEdge
    : edges.east
      ? eastEdge - start.x
      : start.width;
  let height = edges.north
    ? startBottom - northEdge
    : edges.south
      ? southEdge - start.y
      : start.height;

  // A press that has not travelled changes nothing, even under an aspect lock:
  // correcting the ratio on a zero-delta move would resize the box before the
  // user has dragged a pixel, and the correction would be invisible in the
  // gesture that caused it.
  if (width === start.width && height === start.height) {
    return { ...start };
  }

  const min = sizeOr(limits.min) ?? { width: 0, height: 0 };
  const max = sizeOr(limits.max) ?? {
    width: Number.POSITIVE_INFINITY,
    height: Number.POSITIVE_INFINITY,
  };
  const room = roomOf(start, edges, limits.bounds);
  const aspect = limits.aspect;
  const ratio =
    aspect !== undefined && Number.isFinite(aspect) && aspect > 0 ? aspect : undefined;

  if (ratio !== undefined) {
    if (widthDrives(start, width, height)) {
      height = width / ratio;
    } else {
      width = height * ratio;
    }
    const low = Math.max(min.width, min.height * ratio);
    const high = Math.min(
      Math.min(max.width, room.x),
      Math.min(max.height, room.y) * ratio,
    );
    // Limits that cannot all hold describe no box at all: a minimum wider than
    // the maximum, or a floor larger than the container. Refusing the move is the
    // one answer that does not make the box worse — clamping to the floor would
    // *shrink* a box the user is dragging larger, which reads as a broken grip.
    if (low > high) {
      return { ...start };
    }
    width = Math.max(low, Math.min(high, width));
    height = width / ratio;
  } else {
    // Per axis, so a contradictory limit on one edge does not freeze the other:
    // the axis whose floor exceeds its ceiling keeps the size it had.
    const limitX = Math.min(max.width, room.x);
    const limitY = Math.min(max.height, room.y);
    width = limitX < min.width ? start.width : Math.max(min.width, Math.min(limitX, width));
    height = limitY < min.height ? start.height : Math.max(min.height, Math.min(limitY, height));
  }

  const x = edges.west
    ? startRight - width
    : edges.east
      ? start.x
      : start.x + (start.width - width) / 2;
  const y = edges.north
    ? startBottom - height
    : edges.south
      ? start.y
      : start.y + (start.height - height) / 2;
  const resized: Rect = { x, y, width, height };
  return isFiniteRect(resized) ? resized : start;
}
