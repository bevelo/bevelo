// Who owns a pull on a scrollable body inside a sheet: the body, or the sheet.
//
// This is the rule that makes a bottom sheet feel right, and it is one rule in
// two directions. Pulling the sheet toward closing, the body scrolls back to its
// top first and only the pull past the top moves the sheet. Pulling away from
// closing, the sheet grows first (a half-height sheet is expanded before its
// list scrolls) and once it is at its largest place the body scrolls. Each
// direction is the other's mirror, which is why they share one function: written
// separately, the two halves disagree at the edge they meet — the body stops
// one pixel short of its end, or a pull is counted twice and the sheet jumps.
//
// A single event can cross that edge. A finger 10px from the top that travels
// 30px scrolls the body 10 and moves the sheet 20, and both numbers come back,
// so no pixel of travel is lost or applied twice. The invariant the tests hold
// it to is `scrollDelta + extentDelta === -delta`: whatever the body does not
// take, the sheet takes, in the same event.
//
// The signs are one decision and worth stating twice. `delta` is finger travel
// toward the sheet's closing edge: down for a bottom sheet, up for a top sheet,
// right for a right sheet — the same travel `sheet-drag` speaks. `scrollDelta`
// is added to `scrollTop` (positive scrolls the content forward) and
// `extentDelta` is added to the sheet's extent (positive opens the sheet), so
// both read as progress rather than as raw pointer movement.
//
// It is a function of one event, not a state machine with a "the content is
// scrolling" phase. The host already holds the live extent and asks the drag
// model for it every frame; a phase kept in here would be a second copy of that
// state, free to disagree with the extent the sheet is actually at. Whether the
// sheet is at its largest place is the `room` parameter, which the host reads
// from `largestDetent(detents) - extent`.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** Who moved for one event. */
export type ScrollOwner =
  /** The body scrolled and the sheet did not move. */
  | "scroll"
  /** The sheet took the event and the body did not scroll. */
  | "sheet"
  /** One event crossed the body's edge: both moved. */
  | "split";

/** Why the event was split the way it was. */
export type ScrollHandoffReason =
  /** The body had room in that direction and took the whole pull. */
  | "body-scrolls"
  /** The body reached its edge partway and the sheet took the rest. */
  | "body-hand-off"
  /** The body was already at the edge the pull starts from; the sheet takes it. */
  | "sheet-pulls"
  /** The sheet was below its largest place and grew before the body scrolled. */
  | "sheet-expands"
  /** The body and the sheet are both at their limit; the pull goes to the sheet's band. */
  | "sheet-bands"
  /** Nothing happened: a zero or unusable delta. */
  | "no-delta";

/** One event over a scrollable body inside a sheet. */
export interface SheetScrollInput {
  /** The body's scroll offset, px. A bounce past either end is clamped. */
  readonly scrollTop: number;
  /** The body's content height, px. */
  readonly scrollHeight: number;
  /** The body's visible height, px. */
  readonly clientHeight: number;
  /** Finger travel this event, px, positive toward the sheet's closing edge. */
  readonly delta: number;
  /**
   * How far the sheet can still grow before its largest place, px. Defaults to
   * 0, which is "already at its largest" — the state of a sheet with one place.
   */
  readonly room?: number | undefined;
  /**
   * Whether a pull away from closing grows the sheet before the body scrolls.
   * Defaults to true, which is what a half-height sheet needs. False is iOS's
   * `prefersScrollingExpandsWhenScrolledToEdge: false`: the list scrolls first
   * and the sheet grows only at the list's end.
   */
  readonly expandOnScroll?: boolean | undefined;
}

/** What one event should do to the body and to the sheet. */
export interface SheetScrollHandoff {
  readonly owner: ScrollOwner;
  /** Px to add to `scrollTop`: positive scrolls the content forward. */
  readonly scrollDelta: number;
  /** Px to add to the sheet's extent: positive opens the sheet. */
  readonly extentDelta: number;
  readonly reason: ScrollHandoffReason;
}

/**
 * Who moves for one pull, and by how much.
 *
 * The two directions are deliberately not symmetric in their edges. Closing, the
 * body's edge is its top (`scrollTop` 0): there is no content above the first
 * line, so the pull past it drags the sheet. Opening, the body's edge is its
 * end: the sheet grows first only while `expandOnScroll` says so, and after that
 * the content scrolls until it has nothing left, at which point the pull bands
 * the sheet past its largest place instead of being dropped.
 */
export function handoffScroll(input: SheetScrollInput): SheetScrollHandoff {
  const delta = measure(input.delta);
  if (delta === 0) {
    return { owner: "scroll", scrollDelta: 0, extentDelta: 0, reason: "no-delta" };
  }
  const maxScroll = Math.max(0, measure(input.scrollHeight) - measure(input.clientHeight));
  const offset = Math.min(Math.max(measure(input.scrollTop), 0), maxScroll);
  const room = Math.max(0, measure(input.room ?? 0));
  if (delta > 0) {
    return closeHandoff(offset, delta);
  }
  return openHandoff(offset, maxScroll, room, -delta, input.expandOnScroll !== false);
}

/** A pull toward closing: the body scrolls back to its top, then the sheet moves. */
function closeHandoff(offset: number, delta: number): SheetScrollHandoff {
  // How much of the pull the body can take before it is at its top. A body with
  // no overflow has 0, so the sheet takes the pull straight away.
  const back = Math.min(offset, delta);
  const leftover = delta - back;
  const scrollDelta = back > 0 ? -back : 0;
  if (leftover === 0) {
    return { owner: "scroll", scrollDelta, extentDelta: 0, reason: "body-scrolls" };
  }
  return {
    owner: back === 0 ? "sheet" : "split",
    scrollDelta,
    extentDelta: -leftover,
    reason: back === 0 ? "sheet-pulls" : "body-hand-off",
  };
}

/** A pull away from closing: the sheet grows first, then the body scrolls. */
function openHandoff(
  offset: number,
  maxScroll: number,
  room: number,
  pull: number,
  expandOnScroll: boolean,
): SheetScrollHandoff {
  // The sheet's share comes first when a pull expands it, because that is the
  // ordering a half-height sheet has to have: the list under the finger must not
  // scroll while the sheet is still rising, or the same finger does two things.
  const sheetFirst = expandOnScroll ? Math.min(room, pull) : 0;
  const forward = maxScroll - offset;
  const scrollDelta = Math.min(pull - sheetFirst, forward);
  const extentDelta = pull - scrollDelta;
  const owner: ScrollOwner =
    scrollDelta === 0 ? "sheet" : extentDelta === 0 ? "scroll" : "split";
  return {
    owner,
    scrollDelta,
    extentDelta,
    reason: openReason(room, scrollDelta, extentDelta),
  };
}

/** Which rule an opening pull followed, in the order the branches applied. */
function openReason(room: number, scrollDelta: number, extentDelta: number): ScrollHandoffReason {
  if (extentDelta === 0) {
    return "body-scrolls";
  }
  if (extentDelta > room) {
    return "sheet-bands";
  }
  return scrollDelta > 0 ? "body-hand-off" : "sheet-expands";
}

/** A measurement a host has not made yet reads as 0 rather than as NaN. */
function measure(value: number): number {
  return Number.isFinite(value) ? value : 0;
}
