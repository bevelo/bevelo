// What receives focus when a popup closes.
//
// The answer is a destination, not an element: the host owns the elements, and the
// only thing this module knows is which of them is still worth sending focus to.
// That is also what makes it testable — an opener is described by three facts a
// test can write down, and every combination is a line of a table.
//
// Three rules are the whole of it:
//
// 1. A popup that never took focus gives nothing back. A tooltip never moves
//    focus, so "restoring" it would steal focus from wherever the user is now;
//    the same holds for a preview opened by a pointer.
// 2. Focus the user already moved is not taken back. If focus is not inside the
//    popup any more, the user went somewhere on purpose — the field they clicked,
//    the item they tabbed to — and closing the popup is not a reason to undo it.
//    This is the rule most overlay code gets wrong, and the reason the decision is
//    made here rather than at each call site.
// 3. A missing, detached or unfocusable opener means the page's own fallback:
//    focus falls to the document rather than to a node the browser would refuse.
//    A disabled trigger is the case that matters — the popup's close usually
//    disables it — and calling focus() there silently leaves focus nowhere, which
//    is the failure a reader notices as "the keyboard stopped working".
//
// Internal module: not a public subpath.

/** What the host can say about the element that opened the popup. */
export interface OpenerState {
  /** Whether it is still in the document. */
  readonly exists: boolean;
  /**
   * Whether it can take focus now: rendered, enabled, and not inside a subtree
   * that has been made inert. Inertness is part of the question because a modal
   * that opened over the opener leaves it visible and unable to hold focus.
   */
  readonly focusable: boolean;
}

/** What a caller has to know before asking. */
export interface FocusRestoreInput {
  /** The opener's state, when the host still knows which element it was. */
  readonly opener: OpenerState | undefined;
  /** Whether the popup ever moved focus into itself. */
  readonly tookFocus: boolean;
  /** Whether focus is inside the popup now, as it closes. */
  readonly focusInside: boolean;
}

/** Where focus goes. */
export type FocusDestination = "opener" | "body" | "none";

/** Why focus is not sent to the opener. */
export type FocusRestoreReason =
  | "no-opener"
  | "opener-gone"
  | "opener-unfocusable"
  | "popup-held-no-focus"
  | "focus-moved-away";

/** The decision: a destination, and the reason when it is not the opener. */
export type FocusRestore =
  | { readonly to: "opener" }
  | { readonly to: "body"; readonly reason: FocusRestoreReason }
  | { readonly to: "none"; readonly reason: FocusRestoreReason };

/**
 * Where focus goes when a popup closes.
 *
 * `"opener"` means focus it, `"body"` means let focus fall to the document
 * (blur the layer and let the browser choose), and `"none"` means leave focus
 * exactly where it is — the popup did not take it, or the user has already moved
 * it.
 */
export function decideFocusRestore(input: FocusRestoreInput): FocusRestore {
  if (!input.tookFocus) {
    return { to: "none", reason: "popup-held-no-focus" };
  }
  if (!input.focusInside) {
    return { to: "none", reason: "focus-moved-away" };
  }
  const opener = input.opener;
  if (opener === undefined) {
    return { to: "body", reason: "no-opener" };
  }
  if (!opener.exists) {
    return { to: "body", reason: "opener-gone" };
  }
  if (!opener.focusable) {
    return { to: "body", reason: "opener-unfocusable" };
  }
  return { to: "opener" };
}

/** Whether focus returns after an outside press, and when. */
export type OutsidePressFocusRestore = boolean | "later";

/**
 * Whether focus returns after an outside press.
 *
 * Focus stays on a focusable element the press reached. A mouse or pen press
 * waits until it is over, because the browser's own focus change after
 * `pointerdown` would undo an immediate restore. A tap dismisses on `click`,
 * after that change, so it returns at once.
 */
export function outsidePressFocusRestore(press: {
  readonly type: string;
  readonly focusable: boolean;
  readonly consumed: boolean;
}): OutsidePressFocusRestore {
  if (press.focusable && !press.consumed) {
    return false;
  }
  return press.type === "pointerdown" ? "later" : true;
}
