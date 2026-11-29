// The pure logic of the `carousel` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { createGestureRecognizer } from "@ui-kit/dnd";
import type { ManipulationSession, Point, SessionOptions } from "../foundation/direct-manipulation";
import { clampNumber } from "../foundation/number";
import type { Child } from "../description";
import type { Description } from "../description";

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
//    by @ui-kit/motion's `animate` so reduced motion ends the motion synchronously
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
// @stable — follows semver.


/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

/**
 * Pixels a press may travel along the slides' axis before the gesture is
 * committed. Eight is this component's policy for “a swipe is deliberate”,
 * handed to the foundation's session rather than re-implemented as a distance
 * test here.
 */
const SWIPE_INTENT_SLOP = 8;

/** Percent of travel one drag may give the track: one whole slide, either way. */
const SWIPE_TRAVEL = 100;

/** The session's phase rule is the foundation's; only the distance is this file's. */
const SWIPE_SESSION: SessionOptions = { slop: SWIPE_INTENT_SLOP };

/** Why the index changed; reported to no callback today, kept for hosts that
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

type CarouselStates = "playing" | "paused";

/** Why autoplay is holding still; each reason is added and removed on its own. */
type CarouselPauseReason = "focus" | "hover" | "manual" | "gesture";

interface CarouselContext {
  readonly index: number;
}

interface CarouselEvents {
  next: { reason: CarouselReason };
  previous: { reason: CarouselReason };
  go: { index: number; reason: CarouselReason };
  pause: undefined;
  resume: undefined;
  /** A controlled index arriving as a value; never reported back. */
  sync: { index: number };
}

/** The user's motion preference, read once per motion start. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") {
    return false;
  }
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clampIndex(value: number, count: number): number {
  if (count <= 0) {
    return 0;
  }
  const floored = Number.isFinite(value) ? Math.floor(value) : 0;
  return clampNumber(floored, 0, count - 1);
}

/**
 * What the pointer has told us so far.
 *
 * The session is the gesture's phases and its value (the track's percent):
 * pending until the pointer travels past the slop, active while the slides
 * follow it, and cancelled when the axis decision gives the gesture to the
 * page. `basePercent` is the percent the track had when the gesture took over,
 * which every move is measured from, so a press during an animation takes over
 * where the animation had reached instead of jumping to where it started.
 */
interface CarouselDrag {
  readonly pointerId: number;
  /** Percent the track had when the drag took over; undefined until it does. */
  basePercent: number | undefined;
  /** The gesture itself, from foundation/direct-manipulation's session. */
  session: ManipulationSession<number>;
  readonly recognizer: ReturnType<typeof createGestureRecognizer>;
}

/** How many slides there are: the declared count, else the supplied children. */
export function carouselSlideCount(slideCount: number, children: readonly Child[]): number {
  const declared = Number.isFinite(slideCount) ? Math.floor(slideCount) : 0;
  return declared > 0 ? declared : children.length;
}

/** The arrow glyph: an inline chevron, decorative, so the button name is its aria-label. */
function chevron(direction: "previous" | "next"): Description {
  return {
    tag: "svg",
    attrs: {
      viewBox: "0 0 16 16",
      width: "16",
      height: "16",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      focusable: "false",
    },
    children: [
      {
        tag: "path",
        attrs: { d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5" },
      },
    ],
  };
}

