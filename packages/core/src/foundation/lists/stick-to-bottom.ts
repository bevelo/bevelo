// Stick-to-bottom is a foundation module: a log that follows its end — a chat
// streaming a reply, a build output, a terminal — is one decision, and the
// reference kit's version wraps it around a scroller, a ResizeObserver and a wheel
// listener. The part that can be wrong in a way a reader notices is the decision
// itself, so it is asked here as a pure function of the previous state, the
// distance from the end and what the reader just did.
//
// The decision has three parts. "Following" means new content scrolls into view;
// it starts true and stops the moment the reader scrolls up, which is what makes
// reading a long reply possible. "At bottom" is the distance test, kept separate so
// a "jump to latest" button can show without touching following. "Unseen" is
// whether content arrived while the reader was not following, which is the dot on
// that button — cleared only by arriving at the end, not by any frame in between.
//
// The value is returned unchanged when nothing moved, so it can be a snapshot for
// a renderer that compares by reference: a check on every frame must not re-render
// a transcript of ten thousand messages because nothing happened.

/** How close to the end, in pixels, still counts as being at the bottom. Two rows
 * of a chat or a line of code: far enough that a reader's own scrolling does not
 * immediately end following, close enough that the last line is really visible. */
export const STICK_THRESHOLD = 24;

/**
 * Where a log stands.
 * @experimental
 */
export interface StickState {
  /** Whether new content scrolls into view. */
  readonly following: boolean;
  /** Whether the end is in view right now. */
  readonly atBottom: boolean;
  /** Whether content arrived below while not following. Clears at the end. */
  readonly unseen: boolean;
}

/**
 * A log that has just mounted and is following: the state a fresh transcript
 * starts in.
 * @experimental
 */
export const STICKING: StickState = { following: true, atBottom: true, unseen: false };

/**
 * Whether a distance from the end is close enough to count as the end. A negative
 * distance — the browser rubber-banding past the end — is at the bottom; a
 * non-finite one is not, because a broken measurement must not yank a reader's
 * scroll position. A non-finite threshold falls back to {@link STICK_THRESHOLD}
 * instead of turning every distance into "not at the end".
 * @experimental
 */
export function atEnd(distance: number, threshold: number = STICK_THRESHOLD): boolean {
  if (!Number.isFinite(distance)) {
    return false;
  }
  return distance <= (Number.isFinite(threshold) ? threshold : STICK_THRESHOLD);
}

/**
 * What the log does next.
 * @experimental
 */
export interface StickInput {
  /** The state from the last check. */
  readonly state: StickState;
  /** Pixels between the end of the content and the end of the viewport:
   * `scrollHeight - clientHeight - scrollTop` for a vertical scroller. */
  readonly distance: number;
  /** How close counts as the end; defaults to {@link STICK_THRESHOLD}. */
  readonly threshold?: number;
  /** Whether the reader made a gesture that goes up — a wheel up, Up/PageUp/Home,
   * a touch drag down the content. Passed separately from the distance because the
   * gesture is known before the scroll position has moved. */
  readonly scrolledUp?: boolean;
  /** Whether content arrived below since the last check. */
  readonly grew?: boolean;
}

/**
 * The next state of a log.
 *
 * The order of the rules is the behaviour. Arriving at the end always wins: that
 * is what makes a reader who scrolled up and then back down follow again, and it
 * clears "unseen" in the same step so the dot never lingers after the reader has
 * seen the message. A gesture upwards only ends following when it actually left
 * the end — a wheel event that a short transcript cannot satisfy is not a
 * disinterest in following. While following, a growth that outran the scroll keeps
 * following: the next frame catches up, and the value can only be measured after
 * the growth anyway.
 * @experimental
 */
export function stickToBottom(input: StickInput): StickState {
  const { state } = input;
  const bottom = atEnd(input.distance, input.threshold);
  let next: StickState;
  if (bottom) {
    next = { following: true, atBottom: true, unseen: false };
  } else if (input.scrolledUp === true) {
    next = { following: false, atBottom: false, unseen: state.unseen };
  } else if (state.following) {
    next = { following: true, atBottom: false, unseen: false };
  } else {
    next = {
      following: false,
      atBottom: false,
      unseen: state.unseen || input.grew === true,
    };
  }
  const same =
    next.following === state.following &&
    next.atBottom === state.atBottom &&
    next.unseen === state.unseen;
  // The previous object, not an equal one: a renderer that compares by reference
  // must see "nothing changed" as the same value, or every frame re-renders.
  return same ? state : next;
}
