// The arithmetic both popup solvers ask for: where a side puts a box, how much
// room that side leaves, and how one coordinate is kept inside a boundary.
//
// It is its own module because positioning and sizing ask the same three
// questions and differ only in what they do with the answers: the solver has to
// know whether a side has room before it can choose one, and the size a popup is
// capped to is the room that side leaves. Writing the subtraction in both files
// is how the two answers start to disagree at the edges, which is where a popup
// spends its life.
//
// Two rules shape it. Placement is physical: "start" is the left or top edge
// whatever the writing direction, because resolving a logical side means reading
// computed styles, and this layer exists to do arithmetic on numbers a host has
// already measured. And a boundary is a rectangle rather than a size: a
// pinch-zoomed visual viewport has an origin, and a popup confined to a scrolling
// root is confined to that root's rectangle. Carrying only a width and a height
// would push that subtraction into every caller.
//
// The vocabulary itself (Side, Alignment, Placement, Rect, Size) is declared
// once, in the positioning engine, and imported here as types. The import is
// erased, so this module has no runtime dependency on the engine while the
// numbers it produces stay the engine's numbers; redeclaring the same unions is
// how two definitions of "bottom-start" end up disagreeing.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Alignment, Placement, Rect, Side, Size } from "../../engines/positioning";

/** The axis a side grows along: "y" for top and bottom, "x" for left and right. */
export type Axis = "x" | "y";

/** A point in the boundary's coordinates: a popup's leading corner, before collision. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The gap kept between the anchor and the popup when a caller names none.
 *
 * Not re-exported from the folder's index on purpose: the positioning engine
 * already publishes `DEFAULT_OFFSET` and `DEFAULT_PADDING`, and a second public
 * constant holding the same number under another name is the drift this layer
 * exists to remove. When the engine adopts the solver, its constants become
 * aliases of these.
 */
export const DEFAULT_OFFSET = 8;

/** The distance kept between the popup and the boundary's edges when unnamed. */
export const DEFAULT_PADDING = 8;

/** The distance kept between the arrow and the popup's corners when unnamed. */
export const DEFAULT_ARROW_PADDING = 6;

/** Whether a side grows along the y axis. */
export function isVerticalSide(side: Side): boolean {
  return side === "top" || side === "bottom";
}

/** The axis a side grows along. */
export function axisOf(side: Side): Axis {
  return isVerticalSide(side) ? "y" : "x";
}

/** The axis a side is aligned along: the one across the direction it grows. */
export function crossAxisOf(side: Side): Axis {
  return isVerticalSide(side) ? "x" : "y";
}

const OPPOSITE: Record<Side, Side> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

/** The side across the anchor from another: the one a flip lands on. */
export function oppositeSide(side: Side): Side {
  return OPPOSITE[side];
}

/** The leading edge of a rectangle along an axis. */
export function startOf(rect: Rect, axis: Axis): number {
  return axis === "x" ? rect.x : rect.y;
}

/** How far a rectangle or a size reaches along an axis. */
export function extentOf(box: Rect | Size, axis: Axis): number {
  return axis === "x" ? box.width : box.height;
}

/**
 * Where a floating box starts along the cross axis, given how it is aligned to
 * the anchor. A box wider than its anchor gets a negative offset, which is what
 * centres it: the position, not the offset, is what a caller reads.
 */
export function alignmentOffset(
  anchorExtent: number,
  floatingExtent: number,
  alignment: Alignment,
): number {
  switch (alignment) {
    case "start":
      return 0;
    case "end":
      return anchorExtent - floatingExtent;
    default:
      return (anchorExtent - floatingExtent) / 2;
  }
}

/** The side and alignment a placement names. */
export function splitPlacement(placement: Placement): { side: Side; alignment: Alignment } {
  const dash = placement.indexOf("-");
  if (dash === -1) {
    return { side: placement as Side, alignment: "center" };
  }
  return {
    side: placement.slice(0, dash) as Side,
    alignment: placement.slice(dash + 1) as Alignment,
  };
}

/** The placement a side and alignment make. Centre drops the suffix. */
export function joinPlacement(side: Side, alignment: Alignment): Placement {
  return (alignment === "center" ? side : `${side}-${alignment}`) as Placement;
}

/** What decides where a side puts a box. */
export interface SidePointInput {
  readonly side: Side;
  readonly alignment: Alignment;
  readonly anchor: Rect;
  readonly floating: Size;
  /** Gap from the anchor along the side's own axis. Defaults to 8. */
  readonly offset?: number | undefined;
  /**
   * Shift along the anchor, measured inward from the aligned edge: a positive
   * value moves a start-aligned box right and an end-aligned box left, so a
   * caller never has to know which way its alignment points. The alternative —
   * a plain translation — pushes an end-aligned box past the anchor's far edge,
   * which is never what a menu inset from a corner means.
   */
  readonly alignOffset?: number | undefined;
}

/**
 * Where a floating box's leading corner goes on one side of an anchor, before
 * any collision handling.
 *
 * Pure placement: it reports the position the caller asked for, including one
 * outside the boundary. Deciding which side to ask for is the solver's job, and
 * it needs this answer for more than one side to make it.
 */
export function sidePoint(input: SidePointInput): Point {
  const gap = input.offset ?? DEFAULT_OFFSET;
  const inset = input.alignOffset ?? 0;
  const across = (anchorExtent: number, floatingExtent: number): number =>
    alignmentOffset(anchorExtent, floatingExtent, input.alignment) +
    (input.alignment === "end" ? -inset : inset);
  const { anchor, floating } = input;
  switch (input.side) {
    case "top":
      return { x: anchor.x + across(anchor.width, floating.width), y: anchor.y - floating.height - gap };
    case "bottom":
      return {
        x: anchor.x + across(anchor.width, floating.width),
        y: anchor.y + anchor.height + gap,
      };
    case "left":
      return {
        x: anchor.x - floating.width - gap,
        y: anchor.y + across(anchor.height, floating.height),
      };
    default:
      return {
        x: anchor.x + anchor.width + gap,
        y: anchor.y + across(anchor.height, floating.height),
      };
  }
}

/** The three things a room question needs. */
export interface RoomInput {
  readonly side: Side;
  readonly anchor: Rect;
  readonly boundary: Rect;
  /** Gap from the anchor along the side's axis. Defaults to 8. */
  readonly offset?: number | undefined;
  /** Distance kept from the boundary's edges. Defaults to 8. */
  readonly padding?: number | undefined;
}

/** Whether a side grows towards increasing coordinates. */
function growsForward(side: Side): boolean {
  return side === "bottom" || side === "right";
}

/**
 * The space a side leaves for a popup, measured from the anchor's far edge to
 * the boundary's inset edge along the side's own axis.
 *
 * Signed on purpose: a negative room means the anchor is already past the
 * boundary's inset on that side, and two unusable sides still have to be told
 * apart — the less negative one is the one to fall back to. A caller that wants
 * a length to write into a stylesheet clamps, which is what {@link availableSpace}
 * does.
 */
export function roomOn(input: RoomInput): number {
  const gap = input.offset ?? DEFAULT_OFFSET;
  const padding = input.padding ?? DEFAULT_PADDING;
  const axis = axisOf(input.side);
  const near = startOf(input.boundary, axis) + padding;
  const far = startOf(input.boundary, axis) + extentOf(input.boundary, axis) - padding;
  const anchorStart = startOf(input.anchor, axis);
  const anchorEnd = anchorStart + extentOf(input.anchor, axis);
  return growsForward(input.side) ? far - (anchorEnd + gap) : anchorStart - gap - near;
}

/**
 * The room a side leaves on both axes: the side's own axis and the full width or
 * height of the padded boundary for the other.
 *
 * This is the shape a stylesheet wants for `--available-width` and
 * `--available-height`, which is why the cross axis is the padded boundary
 * rather than the anchor's span: a panel aligned to a narrow trigger is still as
 * wide as the page allows.
 */
export function availableSpace(input: RoomInput): Size {
  const padding = input.padding ?? DEFAULT_PADDING;
  const axis = axisOf(input.side);
  const room = Math.max(0, roomOn(input));
  const across = Math.max(0, extentOf(input.boundary, axis === "x" ? "y" : "x") - padding * 2);
  return axis === "x" ? { width: room, height: across } : { width: across, height: room };
}

/**
 * Keeps one coordinate inside a padded boundary, for a box of that size.
 *
 * When the box is larger than the padded boundary both bounds cannot hold at
 * once, and the leading one wins: the box starts at the inset edge and its far
 * edge overflows. That is the useful failure — an overlay too big for its
 * boundary should still start where the reader's eye is — and it is the same
 * answer the positioning engine gives, which is why the rule is here and not
 * repeated in the solver.
 */
export function clampAlong(
  value: number,
  size: number,
  boundary: Rect,
  axis: Axis,
  padding: number = DEFAULT_PADDING,
): number {
  const near = startOf(boundary, axis) + padding;
  const far = startOf(boundary, axis) + extentOf(boundary, axis) - padding - size;
  return Math.max(near, Math.min(value, Math.max(near, far)));
}
