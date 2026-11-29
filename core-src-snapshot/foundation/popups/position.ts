// Where a popup goes: which side of its anchor, where along that side, and where
// the arrow that points at the anchor sits.
//
// The solver returns a finished rectangle rather than a pair of styles, because
// the three questions are one answer: the side decides the axis the box grows
// along, the shift along the anchor only happens on the other axis, and the
// arrow's offset is measured from the corner the side chose. A caller that
// re-derived any of them would be re-deriving the other two, and a stylesheet
// keyed on the returned placement would lie about where the box went.
//
// Four decisions are worth the words:
//
// 1. A side is chosen by room, not by a preference order. The preferred side wins
//    when the box fits on it, its opposite wins when the box fits only there, and
//    when neither fits the roomier one is used and reported as "overflowing". The
//    engine's candidate list (preferred, opposite, then the two perpendicular
//    sides) is gone: a menu with no room below and none above used to appear
//    beside its trigger, which no native menu does and no stylesheet expects. The
//    roomier side is also the one a height cap makes usable, so it is the side the
//    size solver can finish.
// 2. Only the cross axis is shifted. Sliding the box along the anchor is what
//    keeps a wide panel below its trigger instead of flipping it above; the axis
//    the side chose is never clamped, because a box too tall for its side has to
//    stay attached to its anchor and report the overflow. The engine's clamp on
//    that axis lifted a menu up over its own trigger.
// 3. A shift never goes further than the anchor. When the anchor scrolls out of
//    view its popup leaves with it instead of parking at the boundary edge, which
//    is the difference between an attached overlay and a floating one.
// 4. The arrow points at the anchor's centre, or as close as its padding allows,
//    and says whether it had to stop short. A stylesheet that clamps the arrow
//    itself cannot tell, so the flag is the only way to decide to drop the arrow
//    or park it in a corner.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Alignment, Placement, Rect, Side, Size } from "../../engines/positioning";
import {
  axisOf,
  availableSpace,
  clampAlong,
  crossAxisOf,
  DEFAULT_ARROW_PADDING,
  DEFAULT_PADDING,
  extentOf,
  joinPlacement,
  oppositeSide,
  roomOn,
  sidePoint,
  splitPlacement,
  startOf,
} from "./axis";
import type { Point } from "./axis";

/** Which rule decided the side. */
export type PositionResolution = "preferred" | "flipped" | "overflowing";

/** Where the arrow goes along the edge facing the anchor. */
export interface ArrowOffset {
  /** Distance from the popup's leading corner to the arrow's leading corner. */
  readonly offset: number;
  /** Whether it stopped short of pointing at the anchor's centre. */
  readonly clamped: boolean;
}

/** What a caller has to know before asking. */
export interface SolvePositionInput {
  /** The anchor's rectangle, in the boundary's coordinates. */
  readonly anchor: Rect;
  /** The popup's measured size. It has no position yet; that is the answer. */
  readonly floating: Size;
  /** What the popup must stay inside: the viewport, or a scrolling root's rect. */
  readonly boundary: Rect;
  /** The side and alignment asked for. */
  readonly placement: Placement;
  /** Gap from the anchor along the chosen side. Defaults to 8. */
  readonly offset?: number | undefined;
  /** Inset from the aligned edge. See `sidePoint`. */
  readonly alignOffset?: number | undefined;
  /** Distance kept from the boundary's edges. Defaults to 8. */
  readonly padding?: number | undefined;
  /** The arrow's measured size, when the popup renders one. */
  readonly arrow?: Size | undefined;
  /** Distance kept between the arrow and the popup's corners. Defaults to 6. */
  readonly arrowPadding?: number | undefined;
}

/**
 * The answer: a rectangle (so it can be handed to anything that takes one) plus
 * what a stylesheet and an arrow need to know about it.
 */
export interface PositionSolution extends Rect {
  readonly side: Side;
  readonly alignment: Alignment;
  /** The side and alignment actually used, after a flip. */
  readonly placement: Placement;
  /** The room the chosen side leaves, for a max-width and a max-height. */
  readonly available: Size;
  /** Where the arrow goes, when one was measured. */
  readonly arrow: ArrowOffset | undefined;
  /** Whether the whole box ended up inside the padded boundary. */
  readonly fits: boolean;
  readonly resolution: PositionResolution;
}

interface SideChoice {
  readonly side: Side;
  readonly resolution: PositionResolution;
}

/**
 * The side to use: the one with room for the box, else the one across the
 * anchor, else the roomier of the two.
 *
 * A tie keeps the preferred side, so an anchor in a viewport with no room at all
 * does not flip on every scroll frame by a hair. Perpendicular sides are not
 * candidates; see the module header for why.
 */
function chooseSide(input: SolvePositionInput, preferred: Side): SideChoice {
  const extent = extentOf(input.floating, axisOf(preferred));
  const room = (side: Side): number =>
    roomOn({
      side,
      anchor: input.anchor,
      boundary: input.boundary,
      offset: input.offset,
      padding: input.padding,
    });
  const preferredRoom = room(preferred);
  if (extent <= preferredRoom) {
    return { side: preferred, resolution: "preferred" };
  }
  const other = oppositeSide(preferred);
  const otherRoom = room(other);
  if (extent <= otherRoom) {
    return { side: other, resolution: "flipped" };
  }
  return otherRoom > preferredRoom
    ? { side: other, resolution: "overflowing" }
    : { side: preferred, resolution: "overflowing" };
}

/**
 * Slides the box along the cross axis until it is inside the padded boundary,
 * but never further than the anchor: the popup stays over the element it belongs
 * to even when that element has scrolled most of the way out.
 */
function shiftOntoAnchor(point: Point, side: Side, input: SolvePositionInput): Point {
  const axis = crossAxisOf(side);
  const size = extentOf(input.floating, axis);
  const padding = input.padding ?? DEFAULT_PADDING;
  const clamped = clampAlong(point[axis], size, input.boundary, axis, padding);
  if (clamped === point[axis]) {
    return point;
  }
  const anchorStart = startOf(input.anchor, axis);
  const limited = Math.min(
    Math.max(clamped, anchorStart - size),
    anchorStart + extentOf(input.anchor, axis),
  );
  return axis === "x" ? { x: limited, y: point.y } : { x: point.x, y: limited };
}

/** Whether a placed box is entirely inside the padded boundary. */
function fitsInside(point: Point, size: Size, boundary: Rect, padding: number): boolean {
  return (
    point.x >= boundary.x + padding &&
    point.y >= boundary.y + padding &&
    point.x + size.width <= boundary.x + boundary.width - padding &&
    point.y + size.height <= boundary.y + boundary.height - padding
  );
}

/**
 * Where to put the arrow along the edge facing the anchor: under the anchor's
 * centre, kept its own padding away from both corners.
 *
 * The padded bound wins when the popup is too small to hold the arrow plus that
 * padding. An arrow a pixel inside a corner still points at the right thing; a
 * negative offset would put it outside the box it decorates.
 */
function arrowOffset(
  anchor: Rect,
  box: Rect,
  arrow: Size,
  side: Side,
  padding: number,
): ArrowOffset {
  const axis = crossAxisOf(side);
  const length = extentOf(arrow, axis);
  const centre = startOf(anchor, axis) + extentOf(anchor, axis) / 2 - startOf(box, axis);
  const ideal = centre - length / 2;
  const farthest = extentOf(box, axis) - length - padding;
  const offset = Math.max(padding, Math.min(ideal, Math.max(padding, farthest)));
  return { offset: Math.round(offset), clamped: Math.abs(offset - ideal) > 0.5 };
}

/**
 * The placement, position, available room and arrow offset of a popup against an
 * anchor, inside a boundary.
 *
 * Nothing is measured here: every number arrives from the host, so the same
 * numbers give the same answer in a test, in a hidden tab and in a real page.
 * A box that cannot fit is reported — `fits: false` and the roomier side — and
 * still placed, so a caller that never reads the flags gets the least surprising
 * position rather than nothing.
 */
export function solvePosition(input: SolvePositionInput): PositionSolution {
  const { side: preferred, alignment } = splitPlacement(input.placement);
  const choice = chooseSide(input, preferred);
  const base = sidePoint({
    side: choice.side,
    alignment,
    anchor: input.anchor,
    floating: input.floating,
    offset: input.offset,
    alignOffset: input.alignOffset,
  });
  const point = shiftOntoAnchor(base, choice.side, input);
  const padding = input.padding ?? DEFAULT_PADDING;
  const box: Rect = { ...point, width: input.floating.width, height: input.floating.height };
  return {
    ...box,
    side: choice.side,
    alignment,
    placement: joinPlacement(choice.side, alignment),
    available: availableSpace({
      side: choice.side,
      anchor: input.anchor,
      boundary: input.boundary,
      offset: input.offset,
      padding: input.padding,
    }),
    arrow:
      input.arrow === undefined
        ? undefined
        : arrowOffset(
            input.anchor,
            box,
            input.arrow,
            choice.side,
            input.arrowPadding ?? DEFAULT_ARROW_PADDING,
          ),
    fits: fitsInside(point, input.floating, input.boundary, padding),
    resolution: choice.resolution,
  };
}
