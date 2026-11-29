// Whether a gesture closes a sheet. One decision, because a sheet has two ways
// to close and they have to agree: a finger that travelled far enough, and a
// person who pressed Escape or a Close button. Written once, the threshold can
// be tested at its boundary. Written in the pointer handler and again in the
// key handler, the two drift until Escape closes a sheet the drag refuses to,
// which is the sort of disagreement a user reads as a bug in the app.
//
// Every trigger reduces to the same number — the travel it is worth, in px —
// and one comparison decides. A pointer release is worth what the finger
// travelled. Escape, an outside press and an imperative close are worth the
// threshold itself: they are as deliberate as a drag that covered the whole
// way, so they get the same answer, and a test can hold the 40px finger and the
// Escape key to the same line. Making a key a special case that closes
// unconditionally was the alternative, and it is the one that lets a sheet with
// unsaved content close on a stray keypress that the drag beside it would have
// bounced back.
//
// The number is 40px rather than a fraction of the sheet. "Half the height" is
// the more satisfying-looking rule, and it is the one Base UI's drawer uses,
// but a fraction has to be measured against a sheet whose height changes while
// the finger is on it — the keyboard opens, the phone rotates — so the same
// gesture dismisses one moment and settles the next. A fixed distance is the
// same gesture everywhere; a host that wants the fraction passes it as
// `distance`, which is one number rather than one per tallness.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/**
 * The travel, in px, that a release has to cover before it closes the sheet.
 *
 * It is the length of a thumb's deliberate push rather than a nudge: below it a
 * sheet settles back, above it the sheet is on its way out.
 */
export const DISMISS_DISTANCE = 40;

/**
 * The speed, in px/ms, that turns a release into a flick.
 *
 * 0.5 is the same number Base UI's drawer and the reference kit use, so a sheet
 * ported from either keeps its feel. Above it, the finger's intent is read from
 * the direction rather than the distance, which is why a 10px flick closes a
 * sheet that a 39px crawl does not.
 */
export const FLICK_VELOCITY = 0.5;

/**
 * How a sheet was told to close.
 *
 * A release carries the numbers the finger produced; the other three are
 * deliberate acts with no travel of their own, and are worth the threshold.
 */
export type SheetDismissTrigger =
  | {
      readonly kind: "release";
      /** Travel toward the closing edge, px, positive when closing. */
      readonly travel: number;
      /** Release velocity, px/ms, positive when closing. */
      readonly velocity: number;
    }
  | { readonly kind: "escape" }
  | { readonly kind: "outside-press" }
  /** A Close button, a row action, a host calling close. */
  | { readonly kind: "close" };

/** Why the gesture did or did not close the sheet. */
export type SheetDismissCause =
  /** The finger travelled at least the threshold. */
  | "distance"
  /** The release carried enough speed toward closing. */
  | "flick"
  /** Escape, an outside press or an imperative close: deliberate by definition. */
  | "deliberate"
  /** The gesture was real but did not commit. */
  | "short"
  /** The sheet is not dismissible, so no gesture closes it. */
  | "refused";

/** What a host may change about the decision. */
export interface SheetDismissPolicy {
  /** Whether any gesture may close it. Defaults to true. */
  readonly dismissible?: boolean | undefined;
  /** Travel, in px, a release has to cover. Defaults to {@link DISMISS_DISTANCE}. */
  readonly distance?: number | undefined;
  /** Speed, in px/ms, that counts as a flick. Defaults to {@link FLICK_VELOCITY}. */
  readonly flickVelocity?: number | undefined;
}

/** What one gesture does to the sheet. */
export interface SheetDismissDecision {
  readonly dismiss: boolean;
  readonly cause: SheetDismissCause;
  /**
   * The travel the trigger was worth, in px.
   *
   * Reported for every trigger, including the deliberate ones, because that is
   * the whole point of the module: a host that logs a dismissal can see that a
   * key and a finger were weighed on the same scale.
   */
  readonly travel: number;
}

/**
 * What a gesture does to a sheet: close it, or leave it where it is.
 *
 * A sheet that cannot be dismissed answers "no" to every trigger, which is what
 * lets a component route Escape, an outside press and a swipe attempt through
 * one call and report a refused swipe the same way it reports a refused key.
 */
export function decideSheetDismiss(
  trigger: SheetDismissTrigger,
  policy: SheetDismissPolicy = {},
): SheetDismissDecision {
  const distance = policy.distance ?? DISMISS_DISTANCE;
  const flickVelocity = policy.flickVelocity ?? FLICK_VELOCITY;
  const travel =
    trigger.kind === "release" ? closingTravel(trigger.travel) : distance;
  if (policy.dismissible === false) {
    // The travel is reported rather than dropped: a refused swipe and a refused
    // key are the same answer, and a host that logs one can say how far the
    // finger got before the sheet declined.
    return { dismiss: false, cause: "refused", travel };
  }
  if (trigger.kind !== "release") {
    return { dismiss: true, cause: "deliberate", travel };
  }
  if (travel >= distance) {
    return { dismiss: true, cause: "distance", travel };
  }
  // The velocity is signed like the travel — positive toward the closing edge —
  // so a flick that opens the sheet is never a dismissal. That is the mistake a
  // speed-only comparison makes: an upward flick is fast and closes nothing.
  if (trigger.velocity >= flickVelocity) {
    return { dismiss: true, cause: "flick", travel };
  }
  return { dismiss: false, cause: "short", travel };
}

/**
 * The travel that counts toward closing: a finger that ended up further from
 * closing than it started has travelled nowhere for this decision.
 */
function closingTravel(travel: number): number {
  if (!Number.isFinite(travel)) {
    return 0;
  }
  return travel > 0 ? travel : 0;
}
