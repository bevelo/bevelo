// When focus enters a region — a dialog, a form section, a toolbar — a screen
// reader says where it is only if the region's name is announced on the way in.
// Focus landing on the region's first field otherwise reads as "Name, edit",
// and the user has no idea a dialog opened, let alone which one.
//
// The decision is what to say and when to say it, which is a small machine: an
// entry announces, a move between the region's own parts does not, and a second
// entry event for the same arrival does not either — React and the browser can
// both deliver one focus move twice, and hearing a dialog's name twice is the
// bug this file exists to prevent. The DOM binding that feeds it lives in
// dom.ts; the text and the guard are values.

/**
 * Whether focus is inside a region, and what happened last.
 * @experimental
 */
export interface FocusWithinState {
  /** Whether focus is inside the region now. */
  readonly inside: boolean;
}

/**
 * The state before anything has been focused.
 * @experimental
 */
export const FOCUS_OUTSIDE: FocusWithinState = { inside: false };

/**
 * What happened to focus, as the region's binding reports it.
 * @experimental
 */
export type FocusWithinEvent =
  | {
      readonly kind: "enter";
      /** The region's accessible name; undefined when it has none. */
      readonly label: string | undefined;
      /** The region's role, when it is worth hearing: "dialog", "region". */
      readonly role?: string;
    }
  | { readonly kind: "within" }
  | { readonly kind: "leave" };

/**
 * The message to announce for a region on entry, or undefined for silence.
 *
 * `role, label` is the order a screen reader itself uses for a container, so a
 * dialog called Details reads as "dialog, Details". A region with no name is
 * silent even when it has a role: "region" on its own tells the user nothing
 * they can act on, and every entry would repeat it.
 * @experimental
 */
export function focusWithinMessage(label: string | undefined, role?: string): string | undefined {
  const name = label?.trim() ?? "";
  if (name === "") {
    return undefined;
  }
  const kind = role?.trim() ?? "";
  return kind === "" ? name : `${kind}, ${name}`;
}

/**
 * The next state and the message to announce for it.
 *
 * An `enter` while the state already says inside is the duplicate arrival, and
 * it is silent: it is the second half of one focus move, not a new one. A
 * `leave` only flips the state back, so the next real entry announces again —
 * a dialog closed and reopened must still say its name.
 * @experimental
 */
export function nextFocusWithin(
  state: FocusWithinState,
  event: FocusWithinEvent,
): { readonly state: FocusWithinState; readonly message: string | undefined } {
  if (event.kind === "leave") {
    return { state: FOCUS_OUTSIDE, message: undefined };
  }
  if (event.kind === "within") {
    return { state: { inside: true }, message: undefined };
  }
  if (state.inside) {
    return { state, message: undefined };
  }
  return {
    state: { inside: true },
    message: focusWithinMessage(event.label, event.role),
  };
}
