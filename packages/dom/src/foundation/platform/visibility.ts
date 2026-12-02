// Whether anything on this page is worth doing right now: visible, off screen,
// in a hidden tab, or frozen by the browser.
//
// Every animation, poller, measurement and announcement eventually asks "is the
// user there?", and answering it ad hoc gives different answers: one check reads
// `document.hidden`, another IntersectionObserver, a third assumes yes. The four
// states differ in ways that matter more than the boolean they collapse into. A
// hidden tab runs no frames (an animation started there jumps on return and its
// transitionend never fires), reports stale layout (measuring it places a panel
// from last paint's numbers) and throttles timers to one a minute (a burst of
// results arrives when the user returns). An off-screen box is different again:
// its layout is current, so measuring it is right, but animating it is a battery
// cost nobody sees.
//
// So the state is a decision and the policy a table over it, both pure. The
// adapter that reads `document.visibilityState`, the page lifecycle and an
// intersection entry lives in `dom.ts`.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** The four things a page can be, from the point of view of work worth doing. */
export type VisibilityState = "visible" | "offscreen" | "hidden" | "frozen";

/**
 * The signals the decision reads.
 * @experimental
 */
export interface VisibilitySignals {
  /** `document.visibilityState === "hidden"`: another tab, a minimised window. */
  readonly documentHidden?: boolean;
  /** The page lifecycle is frozen (a back/forward cache entry): no timers, no
   * frames, and a state written now is thrown away on restore. */
  readonly pageFrozen?: boolean;
  /** IntersectionObserver's `isIntersecting`, or the element's own measurement. */
  readonly intersecting?: boolean;
}

/**
 * The state the signals describe.
 *
 * Frozen outranks hidden, and both outrank off screen. The order matters because
 * the signals are not exclusive: a frozen page is also often hidden, and a hidden
 * page's elements report `isIntersecting: false` — the one state that explains
 * why nothing can be done is the strongest one, not the last one read.
 * @experimental
 */
export function visibilityState(signals: VisibilitySignals): VisibilityState {
  if (signals.pageFrozen === true) {
    return "frozen";
  }
  if (signals.documentHidden === true) {
    return "hidden";
  }
  // No answer for the box means "not measured", which is not the same as off
  // screen: a component that has not measured itself yet is on screen by default.
  return signals.intersecting === false ? "offscreen" : "visible";
}

/**
 * What a component is allowed to do in each state.
 * @experimental
 */
export interface VisibilityPolicy {
  readonly state: VisibilityState;
  /** Whether an animation will be seen. False off screen (nobody is looking) and
   * false while hidden (the engine throttles frames, so the animation is not
   * slower, it is skipped and then jumped when the tab returns). */
  readonly animates: boolean;
  /** Whether a measurement means anything. Off screen it does — the layout is
   * current and a panel must be measured before it can be placed. Hidden and
   * frozen it does not: the last paint's numbers are what a hidden tab reports. */
  readonly measures: boolean;
  /** Whether a timer or a fetch is worth starting. */
  readonly polls: boolean;
  /** Whether focus may be moved here. A hidden document sends focus() to the body
   * and the focus is lost; an off-screen element is fine, because focusing it
   * scrolls it into view, which is how "open this dialog" works from a trigger
   * below the fold. */
  readonly acceptsFocus: boolean;
  /** Whether a live-region write is worth making. Off screen it is: an
   * announcement is for the assistive technology, which does not need the element
   * on screen — dropping it would silence the only user who reads it. Hidden it is
   * not, because the text waits in the DOM and is read in a burst on return. */
  readonly announces: boolean;
}

/**
 * The policy for a state.
 *
 * The one option is off-screen polling: a component that must keep a counter
 * moving while it is scrolled past (an unread count, a ticker) asks for it by
 * name, because the default — no work while nobody is looking — is what keeps a
 * long page from running a hundred intervals.
 * @experimental
 */
export function visibilityPolicy(
  signals: VisibilitySignals,
  options: { readonly offscreenPolling?: boolean } = {},
): VisibilityPolicy {
  const state = visibilityState(signals);
  const visible = state === "visible";
  const offscreen = state === "offscreen";
  return {
    state,
    animates: visible,
    measures: visible || offscreen,
    polls: visible || (offscreen && options.offscreenPolling === true),
    acceptsFocus: visible || offscreen,
    announces: visible || offscreen,
  };
}

/** What a threshold crossing means. */
export type Crossing = "entered" | "left" | "unchanged";

/**
 * How much of an element must be on screen before it counts as visible, and how
 * little before it stops.
 * @experimental
 */
export interface CrossingOptions {
  /** Ratio above which the element counts as entered. Default 0: any pixel. */
  readonly enterAt?: number;
  /** Ratio at or below which it counts as left. Default 0: no pixel. */
  readonly exitAt?: number;
}

function ratioOf(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : fallback;
}

/**
 * Whether an intersection ratio crossed the line, from the state it was in.
 *
 * The two thresholds exist for one bug: an element sitting exactly on a fold
 * reports ratios around the threshold every frame, and a component that starts
 * work on "entered" and stops on "left" restarts it dozens of times per scroll.
 * A gap between the thresholds makes the state sticky. The gap is normalised —
 * an `exitAt` above `enterAt` would be a band that is both entered and left, so
 * the exit is pulled down to the entry rather than trusted.
 *
 * A ratio that is not a number answers "unchanged": a measurement the page cannot
 * make must not flip a component's state, and a NaN would do exactly that.
 * @experimental
 */
export function crossedVisibility(
  visible: boolean,
  ratio: number,
  options: CrossingOptions = {},
): Crossing {
  if (!Number.isFinite(ratio)) {
    return "unchanged";
  }
  const enterAt = ratioOf(options.enterAt, 0);
  const exitAt = Math.min(ratioOf(options.exitAt, 0), enterAt);
  if (!visible) {
    return ratio > enterAt ? "entered" : "unchanged";
  }
  return ratio <= exitAt ? "left" : "unchanged";
}
