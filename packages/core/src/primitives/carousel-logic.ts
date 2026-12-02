// A carousel: slides on one axis, moved by arrows, dots, the keyboard, a swipe
// and an optional timer.
//
// Three inputs are injected because this component must stay deterministic:
// the motion frames (`scheduler`), the autoplay delays (`schedule`) and the
// reduced-motion answer (`reducedMotion`, defaulting to the platform's media
// query). Nothing here reads a clock or `matchMedia` directly, which is why a
// test can advance the slide animation frame by frame and fire the autoplay
// timer by hand.
//
// Decisions:
//
// 1. The track is translated, not the slides faded, and the translation is driven
//    by @bevelo/motion's `animate` so reduced motion ends the motion synchronously
//    at the target. The track's percentage offset is the component's state: an
//    interrupted slide resumes from the value the last frame wrote, never from
//    the index, so a fast double-advance does not jump.
// 2. The region is the single interactive surface (tabindex 0) and the buttons
//    are ordinary controls; arrow keys follow the axis, Home/End jump to the
//    ends. The arrows are disabled at the ends when `loop` is false rather than
//    silently doing nothing.
// 3. Autoplay pauses are reference-counted. Focus, the pointer and the play
//    control each add a reason and take only their own away, so leaving focus
//    while the pointer is still over the region stays paused. That pause is a
//    machine state, not a flag: a paused carousel must also stop scheduling, and
//    the state name is what the effect that owns the timer reads. Without loop,
//    autoplay stops at the last slide because the `next` event is refused there
//    and a refused event never reschedules.
// 4. Inactive slides are `inert` as well as `aria-hidden`. aria-hidden alone
//    removes a slide from the accessibility tree but leaves its links and
//    buttons in the tab order — the classic aria-hidden-focus violation, which
//    makes Tab disappear into an invisible slide. inert takes the subtree out
//    of focus, hit-testing and the accessibility tree in one attribute; the
//    active slide has neither attribute.
// 5. The play/pause button exists only when autoplay is configured (autoplayMs
//    above zero), because a control that cannot do anything is noise. It reports
//    the user's choice, not the momentary state: a press adds or removes the
//    manual reason, and the label changes once even while focus or the pointer is
//    holding the carousel still. That is the APG rotation control's behaviour,
//    and it is the only shape that is operable: the pointer and the focus are
//    inevitably inside the region at the moment the control is pressed, so a
//    label derived from the momentary state would flip and make the press mean
//    the opposite of what the user just saw. Reduced motion removes autoplay
//    entirely, so the button reports paused there.
// 6. A swipe is recognised only along the axis the slides sit on: the recogniser
//    is given the two directions that axis allows, so a perpendicular swipe is
//    filtered out before it reaches the component and the page keeps its scroll.
//    The gesture's phases are foundation/direct-manipulation's session (pending
//    until the pointer travels past its slop) and the track's percent is its
//    dragPoint (the axis lock, plus one slide of travel as the bounds). Which
//    axis owns a gesture stays here, because the page's scroll is a policy, not
//    shared maths. The track follows the pointer from the frame the gesture took
//    over (an in-flight slide stops there) and the release settles through the
//    same `animate` call an index change uses — reduced motion ends it
//    synchronously. Autoplay adds its pause reason only once the gesture is
//    known to be along the axis, so a scroll never stops rotation.
//
// Slides are host content, one Child per slide, taken positionally: rendering a
// callback per slide would make the description tree depend on host data.
//
// Internal module: not a public subpath.

import {} from "@bevelo/dnd";
import {} from "../foundation/number";
import type { Child } from "../description";
import type {} from "../description";

/** Why the index changed. No callback reports it; it is named for hosts that
 * want to mirror the component's vocabulary in their own analytics. */
export type CarouselReason =
  | "next"
  | "previous"
  | "dot"
  | "keyboard"
  | "autoplay"
  | "swipe"
  | "imperative";

/** The imperative surface an adapter exposes. */
export interface CarouselApi {
  /** The slide on screen, after controlled and clamped resolution. */
  index(): number;
  /** Slides in the carousel. */
  count(): number;
  next(): void;
  previous(): void;
  /** Jumps to a slide; out-of-range indexes clamp. */
  go(index: number): void;
  /** Whether autoplay is currently running. */
  isPlaying(): boolean;
}

/** How many slides there are: the declared count, else the supplied children. */
export function carouselSlideCount(slideCount: number, children: readonly Child[]): number {
  const declared = Number.isFinite(slideCount) ? Math.floor(slideCount) : 0;
  return declared > 0 ? declared : children.length;
}


/** Autoplay as the host spelled it: a running/paused flag and the reasons holding it. */
export interface CarouselPlayingSnapshot {
  readonly playing: boolean;
  readonly reasons: readonly string[];
}

/**
 * The reason autoplay started or stopped between two snapshots: the pause
 * reason that was added or removed (`manual`, `hover`, `focus`...), or
 * `options` when none changed (an `autoplayMs` or reduced-motion change).
 * Undefined while the running flag is unchanged, so nothing is reported.
 */
export function carouselPlayingReason(
  previous: CarouselPlayingSnapshot,
  next: CarouselPlayingSnapshot,
): string | undefined {
  if (previous.playing === next.playing) return undefined;
  return (
    next.reasons.find((entry) => !previous.reasons.includes(entry)) ??
    previous.reasons.find((entry) => !next.reasons.includes(entry)) ??
    "options"
  );
}

/**
 * The autoplay interval a carousel runs with: the host's `autoplayMs`, else
 * three seconds when the host controls or seeds playing, else none.
 */
export function carouselAutoplayMs(
  autoplayMs: number | undefined,
  playing: boolean | undefined,
  defaultPlaying: boolean | undefined,
): number {
  if (autoplayMs !== undefined) return autoplayMs;
  // A host that names `playing` or `defaultPlaying` at all wants autoplay; a
  // false value is a pause, which the manual reason holds, not "no autoplay".
  return playing !== undefined || defaultPlaying !== undefined ? 3000 : 0;
}

/** The controller every adapter's carousel offers beside the primitive's api. */
export interface CarouselControllerMethods {
  /** Shows a page, counted from 1. */
  setPage(page: number): void;
  next(): void;
  previous(): void;
  /** Resumes autoplay the way the play control does. */
  play(): void;
  /** Pauses autoplay the way the pause control does. */
  pause(): void;
}

/** The controller methods over a carousel's api. */
export function carouselControllerMethods(api: {
  go(index: number): unknown;
  next(): unknown;
  previous(): unknown;
  setReason(reason: "manual", active: boolean): void;
}): CarouselControllerMethods {
  return {
    setPage: (page) => {
      api.go(Math.max(0, page - 1));
    },
    next: () => {
      api.next();
    },
    previous: () => {
      api.previous();
    },
    play: () => api.setReason("manual", false),
    pause: () => api.setReason("manual", true),
  };
}
