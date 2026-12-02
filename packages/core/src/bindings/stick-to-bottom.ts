// The DOM binding for the stick-to-bottom decision. stickToBottom (foundation)
// is pure: given the last state, the distance from the end and what the reader
// just did, it answers whether the log follows, whether it is at the end and
// whether anything is unseen. This binding owns the scroller: measuring the
// distance, hearing the wheel and the scroll, scrolling to the end while
// following, and publishing the state as data attributes a "jump to latest"
// button reads.
//
// Internal module: not a public subpath.

import { STICKING, stickToBottom } from "../foundation/lists/stick-to-bottom";
import type { StickState } from "../foundation/lists/stick-to-bottom";

/** Options for {@link bindStickToBottom}. */
export interface StickToBottomOptions {
  /** How close to the end, in pixels, counts as the end. Defaults to 24. */
  readonly threshold?: number;
  /** Called whenever the state actually changes, so a quiet frame never re-renders. */
  readonly onChange?: (state: StickState) => void;
}

/** The handle a stick-to-bottom binding returns. */
export interface StickToBottomBinding {
  /** The current state. */
  state(): StickState;
  /** Scrolls to the end and resumes following: what the "jump to latest" button calls. */
  jumpToEnd(): void;
  /** Content grew; call after the host appends, or wire a ResizeObserver on the content. */
  notifyGrew(): void;
  /** Tears every listener down. The scroll position is left where it is. */
  dispose(): void;
}

function distanceOf(scroller: HTMLElement): number {
  return scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
}

/**
 * Binds a scroller to the log-following decision.
 *
 * Two events need separate handling, because they carry different facts. The
 * wheel gesture is heard on its own: the reader's intent is known before the
 * scroll position has moved, and a wheel up that a short transcript cannot
 * satisfy must not end following. The scroll event is the measurement: distance
 * is only honest there. Content growth the host announces with notifyGrew(),
 * because only the host knows when it appended.
 */
export function bindStickToBottom(scroller: HTMLElement, options: StickToBottomOptions = {}): StickToBottomBinding {
  let state: StickState = STICKING;
  let grew = false;

  function write(): void {
    scroller.toggleAttribute("data-following", state.following);
    scroller.toggleAttribute("data-at-bottom", state.atBottom);
    scroller.toggleAttribute("data-unseen", state.unseen);
  }

  function publish(next: StickState): void {
    if (next === state) return;
    state = next;
    write();
    options.onChange?.(state);
  }

  function check(input: { scrolledUp?: boolean } = {}): void {
    const next = stickToBottom({
      state,
      distance: distanceOf(scroller),
      ...(options.threshold === undefined ? {} : { threshold: options.threshold }),
      ...(input.scrolledUp === undefined ? {} : { scrolledUp: input.scrolledUp }),
      grew,
    });
    grew = false;
    publish(next);
    if (state.following) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  // The wheel gesture and the measurement arrive in different events: the
  // intent is known while the distance is still zero, and the distance is
  // honest only after the scroll. The intent therefore pends — the next scroll
  // measurement consumes it, which is the moment "actually left the end" can
  // be judged.
  let pendingUp = false;

  const onWheel = (event: WheelEvent): void => {
    if (event.deltaY < 0) {
      pendingUp = true;
    }
  };
  const onScroll = (): void => {
    const scrolledUp = pendingUp;
    pendingUp = false;
    check(scrolledUp ? { scrolledUp } : {});
  };

  scroller.addEventListener("wheel", onWheel, { passive: true });
  scroller.addEventListener("scroll", onScroll, { passive: true });
  // The pin comes before the first measurement: a fresh log starts following,
  // and measuring the pre-pin position would publish a not-at-bottom state the
  // reader never saw.
  scroller.scrollTop = scroller.scrollHeight;
  publish(stickToBottom({ state, distance: distanceOf(scroller) }));
  // Attributes are written even when the first measurement changed nothing:
  // a stylesheet reads them from the first frame, and "no change" is not
  // "no state".
  write();

  return {
    state() {
      return state;
    },
    jumpToEnd() {
      scroller.scrollTop = scroller.scrollHeight;
      check();
    },
    notifyGrew() {
      grew = true;
      check();
    },
    dispose() {
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("scroll", onScroll);
    },
  };
}
