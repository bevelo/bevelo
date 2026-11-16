// Lane ownership: the property a stage is deliberately not writing right now.
//
// One writer per property is the rule the live layer exists to keep, but there is one case
// where the stage must stop being that writer: a driver hands a whole segment to the browser
// (an accelerated transform channel, `createWaapiDriver`), and the browser owns the property
// until the animation ends. Two writers on one property do not fail loudly — the later plain
// write silently loses to the animation's forwards fill, which is a bug a caller finds by
// watching an element not move.
//
// This lives in its own module rather than inside stage.ts because the SVG stage carries the
// same machinery (svg.ts repeats stage.ts's passes because the writer is not injectable), and
// the review's own lesson is that two copies of one rule drift: the two stages would own the
// same contract with two implementations of "is this lane claimed" and "what value does the
// screen show". One registry, both stages.
//
// Three decisions:
//
// 1. Claims are counted, not a boolean. Two animations can overlap on one lane (a second run
//    on the same property before the first is released), and a boolean would let the first
//    release hand the lane back while the second still owns it — the writer conflict this
//    exists to prevent, arriving through the release instead of the claim.
// 2. Adoption is a separate call from the release, and the release takes no value. The release
//    does not know what the screen shows; only the owner of the run does. It also has a path
//    with nothing to adopt (a lane released after a failed handover), and a release signature
//    with an optional value would make the honest call site look like an omission.
// 3. Inert after the stage is disposed, never throwing. A claim and its release are an
//    attachment, taken and dropped by a driver during teardown; a teardown order must not turn
//    into an exception in a pointer handler, and the stage's own registration calls are the
//    ones that throw because those are the host's declarations. The rejection of a throw here
//    is deliberate: the run that releases after the stage is gone is the ordinary unmount.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Track } from "./types";

/** What a lane registry needs from the stage that owns it. */
export interface LaneDeps {
  /** Asks the loop for the frame that writes the lane again, or samples the retarget. */
  readonly request: () => void;
  /** The track registered under a name, when the stage has one. */
  readonly trackOf: (name: string) => Track | undefined;
}

/** Which lanes are claimed, and the two verbs that move values across the handover. */
export interface LaneRegistry {
  /** True while at least one owner holds this lane, so both stage passes stay out of it. */
  claimed(name: string): boolean;
  /**
   * Takes the lane. Returns the release, which is idempotent — a teardown path that runs
   * twice must not release a claim it no longer holds.
   */
  claim(name: string): () => void;
  /** Takes the value the screen shows as the track's own, with no travel. See stage.adopt. */
  adopt(name: string, value: number): void;
  /** Writes every claim off and makes the registry inert. Called from the stage's dispose(). */
  dispose(): void;
}

/** A release for a registry that is gone: the claims were written off by dispose(). */
const NOOP_RELEASE = (): void => {};

/** Creates a lane registry for one stage. */
export function createLanes(deps: LaneDeps): LaneRegistry {
  /** Outstanding claims per lane: how many owners hold it, not whether it is held. */
  const counts = new Map<string, number>();
  let disposed = false;

  return {
    claimed(name: string): boolean {
      return counts.has(name);
    },

    claim(name: string): () => void {
      if (disposed) return NOOP_RELEASE;
      counts.set(name, (counts.get(name) ?? 0) + 1);
      let released = false;
      return () => {
        if (released || disposed) return;
        released = true;
        // A release is only handed out by a claim, so the count exists; zero is the reading
        // that would only be reached by a bug, and it is safe to treat like the last release.
        const count = counts.get(name) ?? 0;
        if (count > 1) {
          counts.set(name, count - 1);
          return;
        }
        counts.delete(name);
        // The lane has to be written again, and nobody else is guaranteed to ask: the stage
        // went quiet while the browser owned it. One frame is all this costs — the write job's
        // own successor rule settles the loop afterwards.
        deps.request();
      };
    },

    adopt(name: string, value: number): void {
      if (disposed) return;
      const track = deps.trackOf(name);
      // A claim may exist for a name with no track yet (a host claiming before registering),
      // so adoption is silent for one too: there is no history to correct.
      if (track === undefined) return;
      // A pointer stream that produced NaN must not become the track's history: every later
      // sample would be NaN and the element would disappear (track.ts's rule for launch).
      if (!Number.isFinite(value)) return;
      // jump(), not launch(): the value is where the screen already is, so there is no travel to
      // start and no velocity to inherit — the motion that just ended belonged to the browser.
      // The next state change is what builds a segment, from this value.
      track.jump(value);
      deps.request();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      counts.clear();
    },
  };
}
