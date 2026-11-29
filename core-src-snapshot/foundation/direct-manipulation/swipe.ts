// Swipe-to-reveal: the decisions, with no pointer in sight.
//
// A swipe row is a content element that slides to uncover action trays on
// its two edges. Everything worth testing is arithmetic: which side an
// offset reveals, when a release opens versus runs an action, how far past
// the tray the content may rubber-band, which arrow key opens which side.
// The pointer session, the capture, the `--swipe-x` write and the
// announcements belong to the binder (interactions/swipe.ts), which is why
// none of it is here.
//
// The coordinate convention, once: `offset` is the content's physical
// translateX in px — positive shifts it right, negative left, exactly what
// the finger did. Physical, not logical: RTL never rewrites the offset, it
// only changes which *side* an offset reveals, because the start tray sits
// on the reading-start edge (right in RTL, left in LTR).
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

/** Which edge of the row a tray sits on, in reading order. */
export type SwipeSide = "start" | "end";

/** The committed fact: which row is open and toward which side. */
export interface SwipeOpen {
  readonly key: string;
  readonly side: SwipeSide;
}

/** The live fact while a finger is down: where the content sits and whether
 * it has travelled far enough to count as a full swipe. */
export interface SwipeDraft {
  readonly key: string;
  /** Content offset in px, physical (see the module comment). */
  readonly x: number;
  /** Past `fullSwipe` of the row's width — release runs the first action. */
  readonly full: boolean;
}

/** What the behaviour's state holds: committed open row plus live draft. */
export interface SwipeState {
  readonly open: SwipeOpen | null;
  readonly draft: SwipeDraft | null;
}

/** Fraction of the row's width that counts as a full swipe. */
export const SWIPE_FULL_FRACTION = 0.6;

/** |velocity| in px/ms that makes a release a flick rather than a drag. */
export const SWIPE_FLICK_VELOCITY = 0.5;

/** How much of the over-travel survives the rubber band (1 = no resistance). */
export const SWIPE_RUBBER = 0.4;

/**
 * Which side a physical offset reveals.
 *
 * Positive offset shifts the content right, uncovering the tray on its left
 * edge — the start tray in LTR, the end tray in RTL. `null` at rest: an
 * offset of exactly zero reveals nothing and belongs to no side.
 */
export function swipeSideForOffset(offset: number, rtl: boolean): SwipeSide | null {
  if (offset === 0) {
    return null;
  }
  const positive = offset > 0;
  if (rtl) {
    return positive ? "end" : "start";
  }
  return positive ? "start" : "end";
}

/**
 * The offset the content may actually take: clamped to the trays' combined
 * reach, with over-travel damped by {@link SWIPE_RUBBER} so a hard pull
 * stretches instead of jumping.
 *
 * `startWidth`/`endWidth` are the trays' px widths (0 when a side has no
 * tray). The clamp is asymmetric on purpose: the content can only travel as
 * far as there is something to reveal.
 */
export function swipeOffset(dx: number, startWidth: number, endWidth: number): number {
  const min = -Math.max(0, endWidth);
  const max = Math.max(0, startWidth);
  if (dx < min) {
    return min + (dx - min) * SWIPE_RUBBER;
  }
  if (dx > max) {
    return max + (dx - max) * SWIPE_RUBBER;
  }
  return dx;
}

/** What a release decided. `action` means the full swipe ran its callback —
 * the row closes either way, the difference is only what the host did. */
export type SwipeRelease =
  | { readonly kind: "open"; readonly side: SwipeSide }
  | { readonly kind: "action"; readonly side: SwipeSide }
  | { readonly kind: "close" };

export interface SwipeReleaseInput {
  /** The content's final offset, px — the damped value that was on screen. */
  readonly offset: number;
  /** Release velocity along the offset axis, px/ms, physical sign. */
  readonly velocity: number;
  readonly rtl: boolean;
  /** Tray widths in px; 0 means that side has no actions. */
  readonly startWidth: number;
  readonly endWidth: number;
  /** The row's width, for the full-swipe fraction. */
  readonly rowWidth: number;
  /** Overrides {@link SWIPE_FULL_FRACTION}. */
  readonly fullSwipe?: number | undefined;
  /** Overrides {@link SWIPE_FLICK_VELOCITY}. */
  readonly flickVelocity?: number | undefined;
}

function trayWidth(side: SwipeSide, input: SwipeReleaseInput): number {
  return side === "start" ? input.startWidth : input.endWidth;
}

/**
 * The release verdict, in the order a user experiences it:
 *
 * 1. A full swipe — far enough AND a tray to run — is an action, flick or
 *    not: travelling 60% of the row is a deliberate choice, not an opening.
 * 2. A flick opens the side it was travelling toward, provided that side
 *    has a tray; velocity beats position because the finger already left.
 * 3. Otherwise the offset decides: past half the revealed tray's width
 *    snaps open, short of it snaps shut.
 * 4. Nothing revealed and no flick closes — which is also the idempotent
 *    answer for a row that was never open.
 */
export function swipeRelease(input: SwipeReleaseInput): SwipeRelease {
  const side = swipeSideForOffset(input.offset, input.rtl);
  const flickSide =
    Math.abs(input.velocity) >= (input.flickVelocity ?? SWIPE_FLICK_VELOCITY)
      ? swipeSideForOffset(Math.sign(input.velocity), input.rtl)
      : null;

  if (
    side !== null &&
    trayWidth(side, input) > 0 &&
    Math.abs(input.offset) >= input.rowWidth * (input.fullSwipe ?? SWIPE_FULL_FRACTION)
  ) {
    return { kind: "action", side };
  }
  if (flickSide !== null && trayWidth(flickSide, input) > 0) {
    return { kind: "open", side: flickSide };
  }
  if (side !== null && trayWidth(side, input) > 0) {
    const width = trayWidth(side, input);
    if (Math.abs(input.offset) >= width / 2) {
      return { kind: "open", side };
    }
  }
  return { kind: "close" };
}

/**
 * Which side an arrow key opens, or `null` for keys that are not swipes.
 *
 * The arrow points at the tray it opens: ArrowLeft uncovers the tray on the
 * row's left edge — start in LTR, end in RTL. Escape is not here: closing is
 * the binder's own concern (it also returns focus), not a side decision.
 */
export function swipeKeySide(key: string, rtl: boolean): SwipeSide | null {
  if (key === "ArrowLeft") {
    return rtl ? "end" : "start";
  }
  if (key === "ArrowRight") {
    return rtl ? "start" : "end";
  }
  return null;
}

/** Whether the draft offset counts as a full swipe — the `full` flag's rule,
 * shared so the live hint and the release verdict can never disagree. */
export function swipeIsFull(offset: number, rowWidth: number, fullSwipe?: number | undefined): boolean {
  return Math.abs(offset) >= rowWidth * (fullSwipe ?? SWIPE_FULL_FRACTION);
}
