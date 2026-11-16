// A focus trap answers one question per Tab press: does the browser's own move
// stay inside, and if not, which stop takes focus instead. The answer depends on
// the list of stops, where focus is now and which way it is going — all of which
// the caller has — so it is a value here, and the caller's document listener
// does nothing but act on it.
//
// The rejected alternative is a listener that calls `first.focus()` whenever
// focus leaves and `last.focus()` at the boundary, without a model of the stop
// list: it cannot tell "Tab at the last stop" from "Tab on a part that just left
// the list", so it either never wraps or wraps on the wrong press.

/**
 * What a Tab press inside a trap should do.
 * @experimental
 */
export type TrapTab =
  /** The browser's own move stays inside the trap; let it happen. */
  | { readonly kind: "pass" }
  /** The press is at an edge: move focus to the other end. */
  | { readonly kind: "wrap"; readonly to: string }
  /** Focus is outside the trap (or on its root): pull it to the end the press points at. */
  | { readonly kind: "enter"; readonly to: string };

/**
 * What `trapTab` decides, including the case with no stops inside.
 * @experimental
 */
export type TrapDecision = TrapTab | { readonly kind: "hold" };

/**
 * What a Tab press should do, given the trap's stops in tab order, the key that
 * has focus, and the direction the press is going.
 *
 * `hold` means the trap has no stops inside (a loading panel, a dialog whose
 * content has not rendered): the caller keeps focus on the root for the press
 * rather than letting it leave, which is the only way the user can still press
 * Escape.
 *
 * `enter` covers both "focus was on the root" and "focus escaped to the page",
 * because they are the same situation: this trap does not hold focus and the
 * press is the moment to take it back.
 * @experimental
 */
export function trapTab(
  stops: readonly string[],
  active: string | null,
  direction: "forward" | "backward",
): TrapDecision {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (first === undefined || last === undefined) {
    return { kind: "hold" };
  }
  if (active === null || !stops.includes(active)) {
    return { kind: "enter", to: direction === "forward" ? first : last };
  }
  if (direction === "backward" && active === first) {
    return { kind: "wrap", to: last };
  }
  if (direction === "forward" && active === last) {
    return { kind: "wrap", to: first };
  }
  return { kind: "pass" };
}
