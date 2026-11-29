// A sheet being dragged from a place it can rest: where the finger has put it,
// and where it goes when the finger lets go.
//
// One model, four edges. Everything here is measured along the sheet's own axis
// and counted from its attached edge: the extent is how much of the sheet shows
// in px, and the travel is how far the finger has moved toward that edge. A
// bottom sheet that is dragged down, a left sheet dragged left, and a top sheet
// dragged up all produce positive travel and the same arithmetic — the only
// direction-dependent line in the module is the sign that turns a pointer
// coordinate into that travel. Writing a horizontal copy of this file (as the
// reference kit's per-side helpers invite) is how a bottom sheet gets a rubber
// band and a side sheet gets a clamp.
//
// The three answers, and what each replaces:
//
// 1. The live extent. Between its resting places the sheet follows the finger
//    one to one, because a sheet that lags feels broken. Past the last place it
//    resists on a curve that approaches a limit and never passes it, so pulling
//    harder shows less and less — the shape iOS's sheets have, taken from
//    UIScrollView's rubber band with UIKit's fitted numbers. A sheet that cannot
//    be dismissed resists below its lowest place too, because there is nothing
//    under it to reach: clamping there was the alternative, and a dead edge
//    reads as a frozen sheet rather than a refusing one.
// 2. The release. A fast finger commits by direction, a slow one by distance,
//    and both questions are asked by `sheet-dismiss` so the same threshold
//    answers a swipe and an Escape. The distance is measured past the sheet's
//    last resting place, not from where the drag began: measured from the start,
//    the 40px a finger travels correcting a mis-aimed detent would close a
//    half-height sheet, and a sheet already resting at its lowest place could
//    never be closed by dragging at all.
// 3. The place it settles on. Nearest wins, except that an opening fling lands
//    where its momentum would have finished, and never behind the finger: a
//    flick that projects 30px past the next place still moves the sheet one
//    place, which is what makes a flick read as intent rather than a wobble.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Axis, Point } from "./axis";
import {
  FLICK_VELOCITY,
  decideSheetDismiss,
  type SheetDismissCause,
  type SheetDismissPolicy,
} from "./sheet-dismiss";
import {
  detentIndexAt,
  largestDetent,
  smallestDetent,
  type ResolvedDetent,
} from "./sheet-detents";

/**
 * The edge a sheet comes from.
 *
 * Physical, not logical: a sheet moves toward the edge it is attached to, and
 * resolving a logical `start`/`end` means reading the writing direction off an
 * element. The popups layer already resolves that for positioning, so a host
 * that supports RTL passes the resolved side in rather than this module opening
 * a second door to the document.
 */
export type SheetDirection = "bottom" | "top" | "left" | "right";

/** The axis a sheet travels along: the pointer coordinate that drives it. */
export function sheetAxis(direction: SheetDirection): Axis {
  return direction === "bottom" || direction === "top" ? "y" : "x";
}

/**
 * How far a pointer moved toward the sheet's closing edge, in px.
 *
 * Positive is closing for every edge: down for a bottom sheet, up for a top
 * sheet, right for a right sheet. The movement across the axis is ignored here
 * and by the caller, which is what keeps a diagonal drag from being read as two
 * gestures.
 */
export function dragTravel(direction: SheetDirection, delta: Point): number {
  const along = sheetAxis(direction) === "y" ? delta.y : delta.x;
  return along * closingSign(direction);
}

/**
 * The translation that moves a sheet `distance` px toward its closing edge.
 *
 * The same sign as {@link dragTravel}, so a host can style a drag with the
 * number it already has instead of writing four rules that disagree at the
 * corners.
 */
export function sheetTranslate(direction: SheetDirection, distance: number): Point {
  const toward = distance * closingSign(direction);
  return sheetAxis(direction) === "y" ? { x: 0, y: toward } : { x: toward, y: 0 };
}

/** Which way along the axis is toward the edge the sheet is attached to. */
function closingSign(direction: SheetDirection): 1 | -1 {
  return direction === "bottom" || direction === "right" ? 1 : -1;
}

/** The curve a sheet's resistance past its limits follows. */
export interface SheetBand {
  /** How hard the sheet resists: higher reaches the limit sooner. */
  readonly coefficient: number;
  /** The limit, in px: the most the sheet will show past its edge. */
  readonly dimension: number;
}

/**
 * UIKit's fitted band: 1.9 and 24px, from recorded iOS 26 sheets, where the
 * band stops near 23pt.
 *
 * The other candidate is the container's height as the dimension, which is the
 * shape UIScrollView uses for a scroll view. For a sheet it reads as a sheet
 * that keeps moving for half the screen, so the reference kit fixes the
 * dimension instead and this module does the same.
 */
export const SHEET_BAND: SheetBand = { coefficient: 1.9, dimension: 24 };

/**
 * The rate a release's momentum decays at, per millisecond, when the projection
 * asks where a fling would have stopped: 0.99 is UIScrollView's "fast".
 */
export const SHEET_PROJECTION_RATE = 0.99;

/**
 * How far a drag `overshoot` px past a limit shows, on the band's curve.
 *
 * The formula is `(1 − 1 / (x·c/d + 1))·d`: it starts at 1:1 for a zero
 * overshoot and approaches `d` without reaching it, so no drag, however long,
 * can show more than the limit. Positive overshoot only; a drag inside the range
 * is not resisted, which is why the answer is 0 and not a negative number.
 */
export function rubberBand(overshoot: number, band: SheetBand = SHEET_BAND): number {
  if (!(overshoot > 0) || !(band.dimension > 0)) {
    return 0;
  }
  return (1 - 1 / ((overshoot * band.coefficient) / band.dimension + 1)) * band.dimension;
}

/** What a live drag reads: the sheet's places, where it started, how far it moved. */
export interface SheetExtentInput {
  readonly detents: readonly ResolvedDetent[];
  /** Where the sheet was when the gesture started, px. Not a detent: a drag can catch a settling sheet. */
  readonly from: number;
  /** Finger travel so far, px, positive toward the closing edge. */
  readonly travel: number;
  /** Whether the sheet can be closed. Defaults to true. */
  readonly dismissible?: boolean | undefined;
  /** The resistance past the sheet's limits. Defaults to {@link SHEET_BAND}. */
  readonly band?: SheetBand | undefined;
}

/** Where the finger has put the sheet. */
export interface SheetExtent {
  /** How much of the sheet shows, px from the attached edge. */
  readonly extent: number;
  /**
   * Whether the gesture moves it at all.
   *
   * A sheet with one place and no way to close has nothing for a drag to do, and
   * saying so here is what keeps a component from binding a drag handler that
   * can only fight the page's own scrolling.
   */
  readonly draggable: boolean;
}

/**
 * Whether a sheet has anywhere to be dragged: a second place, or a way to close.
 *
 * One detent plus `dismissible` is draggable, because the drag's whole job is to
 * carry the sheet toward closed. One detent without it is not, and neither is a
 * list that resolved to nothing — the common failure of a host that measured
 * before the sheet had layout.
 */
export function sheetDraggable(
  detents: readonly ResolvedDetent[],
  dismissible = true,
): boolean {
  if (detents.length === 0) {
    return false;
  }
  return detents.length > 1 || dismissible;
}

/**
 * Where the sheet shows for a finger that has travelled `travel` px.
 *
 * Fingers arrive as event deltas, so the caller accumulates the travel against
 * the extent the gesture started from; passing the travel rather than an
 * absolute point is what lets a drag that starts mid-settle pick the sheet up
 * exactly where the spring left it, with no jump.
 */
export function sheetExtent(input: SheetExtentInput): SheetExtent {
  const dismissible = input.dismissible !== false;
  if (!sheetDraggable(input.detents, dismissible)) {
    return { extent: input.from, draggable: false };
  }
  if (!Number.isFinite(input.travel)) {
    // A pointer event with no usable coordinate moves nothing. The alternative,
    // treating it as zero, makes the sheet jump back to where the gesture began
    // on a single bad frame.
    return { extent: input.from, draggable: true };
  }
  const band = input.band ?? SHEET_BAND;
  const finger = input.from - input.travel;
  const largest = largestDetent(input.detents);
  if (finger > largest) {
    return { extent: largest + rubberBand(finger - largest, band), draggable: true };
  }
  if (dismissible) {
    // One to one all the way to closed: the release, not the drag, decides
    // whether the sheet has gone far enough, and a sheet that stopped at the
    // threshold would look like it had already answered.
    return { extent: Math.max(0, finger), draggable: true };
  }
  const smallest = smallestDetent(input.detents);
  if (finger < smallest) {
    return { extent: smallest - rubberBand(smallest - finger, band), draggable: true };
  }
  return { extent: finger, draggable: true };
}

/** Why a release returned the sheet to the place it came from. */
export type SheetSnapBackReason =
  /** Nothing was committed; the nearest place is the one it started on. */
  | "nearest"
  /** The finger tried to close a sheet that cannot be closed. */
  | "refused"
  /** There was nowhere to drag: one place, or none. */
  | "locked";

/** What letting go does to a sheet. */
export type SheetRelease =
  | { readonly action: "dismiss"; readonly cause: SheetDismissCause }
  | { readonly action: "settle"; readonly index: number; readonly extent: number }
  | {
      readonly action: "snap-back";
      readonly index: number;
      readonly extent: number;
      readonly reason: SheetSnapBackReason;
    };

/** A release: where the sheet was, where the finger left it, and how fast. */
export interface SheetReleaseInput extends SheetDismissPolicy {
  readonly detents: readonly ResolvedDetent[];
  /**
   * The detent the gesture started on, or -1 when it caught the sheet between
   * places (mid-settle, or mid-scroll). -1 can settle but never snap back,
   * because there is no place to snap back to.
   */
  readonly origin: number;
  /** Where the sheet is at release, px, as {@link sheetExtent} reported it. */
  readonly extent: number;
  /** Release velocity, px/ms, positive toward the closing edge. Defaults to 0. */
  readonly velocity?: number | undefined;
}

/**
 * What letting go does: close the sheet, settle it on a place, or return it to
 * the one it came from.
 *
 * Settling and snapping back are reported separately even though a snap-back is
 * a settle onto the origin place. The host needs the difference: a settle is a
 * resting place it has to announce, and a snap-back is a gesture that changed
 * nothing, which is also the answer a refused dismissal gets.
 */
export function decideSheetRelease(input: SheetReleaseInput): SheetRelease {
  const dismissible = input.dismissible !== false;
  const origin =
    input.origin >= 0 && input.origin < input.detents.length ? input.origin : -1;
  if (!sheetDraggable(input.detents, dismissible)) {
    return {
      action: "snap-back",
      index: origin,
      extent: input.detents[origin]?.extent ?? 0,
      reason: "locked",
    };
  }
  // A release with no usable extent is where the sheet started: a pointer-up
  // after a broken frame must not invent a place for the sheet to travel to.
  const extent = Number.isFinite(input.extent)
    ? input.extent
    : (input.detents[origin]?.extent ?? 0);
  const velocity = Number.isFinite(input.velocity ?? 0) ? (input.velocity ?? 0) : 0;
  const smallest = smallestDetent(input.detents);
  const commitment = decideSheetDismiss(
    { kind: "release", travel: smallest - extent, velocity },
    input,
  );
  if (commitment.dismiss) {
    return { action: "dismiss", cause: commitment.cause };
  }
  const target = chooseDetent(input.detents, extent, velocity);
  const resting = input.detents[target];
  if (resting === undefined) {
    // Unreachable with a list that resolved to something; kept as an answer
    // rather than an assertion, because a throw here would be thrown from a
    // pointer-up handler.
    return { action: "snap-back", index: -1, extent, reason: "locked" };
  }
  if (target !== origin) {
    return { action: "settle", index: target, extent: resting.extent };
  }
  const closing = smallest - extent > 0 || velocity > 0;
  return {
    action: "snap-back",
    index: target,
    extent: resting.extent,
    reason: commitment.cause === "refused" && closing ? "refused" : "nearest",
  };
}

/**
 * The place a release settles on.
 *
 * Only an opening fling projects, because a closing fling has already been
 * answered by the dismissal decision: there is nothing under the sheet to
 * project toward, only closed.
 */
function chooseDetent(
  detents: readonly ResolvedDetent[],
  extent: number,
  velocity: number,
): number {
  // NaN compares false, so a velocity nobody can explain settles on the nearest
  // place instead of projecting from nowhere.
  if (!(velocity <= -FLICK_VELOCITY)) {
    return detentIndexAt(detents, extent);
  }
  const landed = detentIndexAt(detents, extent + projectDistance(-velocity));
  const detent = detents[landed];
  if (detent !== undefined && detent.extent > extent + 0.5) {
    return landed;
  }
  // The projection stopped short of the next place (or behind it): a fling still
  // moves the sheet one place in the direction it was thrown. Without this a
  // flick that reads 100px of momentum onto a place 200px away would snap back,
  // which is the "the sheet did not hear me" bug.
  return nextDetentAbove(detents, extent);
}

/** The first place above `extent`, or the last one when there is none. */
function nextDetentAbove(detents: readonly ResolvedDetent[], extent: number): number {
  for (let index = 0; index < detents.length; index += 1) {
    const detent = detents[index];
    if (detent !== undefined && detent.extent > extent + 0.5) {
      return index;
    }
  }
  return detents.length - 1;
}

/** Where a fling at `velocity` px/ms would stop, on the projection's curve. */
function projectDistance(velocity: number): number {
  return (velocity * SHEET_PROJECTION_RATE) / (1 - SHEET_PROJECTION_RATE);
}
