// The presence half of a disclosure: not "is it open" but "what is on screen,
// and may a keyboard or a screen reader reach it".
//
// Four phases, because a panel that animates is not in one of two states while
// it moves:
//
//   opening  mounted, visible, interactive — the exit's attributes are gone and
//            the entry's are on
//   open     mounted, visible, interactive
//   closing  mounted, visible, inert — the exit an animation draws, with every
//            input already refused, because a dismissed panel that still takes
//            clicks would let a user act on something that is leaving
//   closed   hidden or unmounted, inert
//
// The dialog, menu, popover and tooltip in this kit each wrote this decision with
// a different pair of booleans (`open || exiting` for "painted", `exiting` for
// inert, `hidden: !painted`), and the accordion wrote a third shape with
// `keepMounted`. The decisions are the same ones; only the host's retention
// policy differs, which is why `keepMounted` is the single option here.
//
// `state` is the phase read the way a stylesheet reads it: a closing panel is
// already "closed" (that is what its exit animation styles), even though it is
// still painted. A caller that needs "is it painted" asks `isPanelVisible`.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { DisclosureState } from "./open";

/** What a panel is doing right now, animation included. */
export type DisclosurePhase = "closed" | "opening" | "open" | "closing";

/** What happened to a disclosure. `enter-end` and `exit-end` are the end of the
 * animation the opening and closing phases stand for. */
export type DisclosurePhaseEvent =
  | { readonly kind: "open" }
  | { readonly kind: "close" }
  | { readonly kind: "enter-end" }
  | { readonly kind: "exit-end" };

/** How a phase change is allowed to behave. */
export interface PhaseOptions {
  /** Whether the panel animates. `false` skips the intermediate phases, which is
   * what reduced motion and a host with no transition ask for. @defaultValue true */
  readonly animate?: boolean;
}

/**
 * The phase after an event.
 *
 * A close that interrupts an opening starts the exit from where it is, and a
 * reopen during an exit starts the entry — the transitions are on the target
 * (`open` or `closed`), not on the phase, so an interrupted animation cannot
 * leave the panel in a phase whose entry attributes never come off.
 *
 * An end event that does not belong to the phase is ignored rather than applied:
 * an exit that finishes after the panel was reopened must not close it, and
 * that is exactly the race a host's animation callback produces.
 */
export function phaseAfter(
  phase: DisclosurePhase,
  event: DisclosurePhaseEvent,
  options?: PhaseOptions,
): DisclosurePhase {
  const animate = options?.animate ?? true;
  if (event.kind === "open") {
    return phase === "open" ? "open" : animate ? "opening" : "open";
  }
  if (event.kind === "close") {
    return phase === "closed" ? "closed" : animate ? "closing" : "closed";
  }
  if (event.kind === "enter-end") {
    return phase === "opening" ? "open" : phase;
  }
  return phase === "closing" ? "closed" : phase;
}

/** Whether the panel is in the DOM and painted: every phase but `closed`. */
export function isPanelVisible(phase: DisclosurePhase): boolean {
  return phase !== "closed";
}

/** How a host retains a closed panel. */
export interface PanelPresenceOptions {
  /**
   * Keeps the panel in the DOM while closed, hidden, for a stylesheet that
   * animates it or a test that asserts its content. @defaultValue false — a
   * closed panel is unmounted, because closed content in the DOM can still be
   * found by find-in-page and has to be hidden from assistive technology twice.
   */
  readonly keepMounted?: boolean;
}

/** What a panel's phase means for its element. */
export interface PanelPresence {
  /** The phase the decision was made for. */
  readonly phase: DisclosurePhase;
  /** `data-state`: what a stylesheet keys the entry and exit styles on. A closing
   * panel reads "closed", because its exit styles are the closed ones. */
  readonly state: DisclosureState;
  /** Whether the element is in the document at all. */
  readonly mounted: boolean;
  /** Whether the element carries `hidden`. Never true while closing: hiding it
   * would skip the animation it is there for. */
  readonly hidden: boolean;
  /** Whether the element carries `inert`. True while closing so the dismissed
   * panel is out of the tab order and the accessibility tree; true while closed
   * for the same reason, even though a hidden panel is already out of both. */
  readonly inert: boolean;
}

/**
 * The element decision for a phase.
 *
 * A closing panel is painted, not hidden, and inert: those three together are the
 * only combination that lets an exit animation run while the panel is already
 * dismissed. A closed panel is hidden when a host kept it mounted and unmounted
 * otherwise, which is the one policy difference between a collapsible (unmounts)
 * and a dialog (keeps a stable element so focus can be moved into it without
 * racing a render).
 */
export function panelPresence(
  phase: DisclosurePhase,
  options?: PanelPresenceOptions,
): PanelPresence {
  const keepMounted = options?.keepMounted ?? false;
  if (phase === "opening" || phase === "open") {
    return { phase, state: "open", mounted: true, hidden: false, inert: false };
  }
  if (phase === "closing") {
    return { phase, state: "closed", mounted: true, hidden: false, inert: true };
  }
  return { phase, state: "closed", mounted: keepMounted, hidden: true, inert: true };
}
