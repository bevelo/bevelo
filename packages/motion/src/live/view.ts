// View transitions: the browser's own shared-element morph.
//
// Where the scene engine morphs by measuring boxes and writing transforms, this
// hands the whole before/after capture to the platform: the browser snapshots
// the old state, runs the update, snapshots the new one, and animates between
// them on the compositor. The two mechanisms are not competitors — a scene
// works everywhere and survives interruption mid-flight; a view transition is
// native, cheaper, and understands things measurement cannot (clipping, corner
// shapes, filtered content), at the price of Chromium/Safari-only support.
//
// The API is Motion's animateView shape: call it with the DOM update, then
// .add() pairs of elements before the new state is captured. Duration and
// easing are applied by retiming the generated ::view-transition pseudo
// animations once `ready` fires — the platform owns their keyframes, the host
// owns their clock.
//
// Rejected alternatives:
// - Polyfilling with the scene engine: that is what scene mode "shared" already
//   is, and silently swapping mechanisms by browser would make the demo's
//   behaviour differ per engine for no caller benefit.
// - Naming elements ourselves per transition: the name must exist before the
//   old snapshot is captured, which only the caller's synchronous code can
//   guarantee; .add() is that code.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** What a view transition needs from its host. */
export interface ViewTransitionOptions {
  /** Duration applied to every pseudo-element animation, in milliseconds. */
  readonly duration?: number;
  /** CSS easing applied to the same animations (keyword or cubic-bezier()). */
  readonly easing?: string;
}

/** A running view transition. */
export interface ViewTransition {
  /** Resolves when the transition's animations finish (or are skipped). */
  readonly finished: Promise<void>;
  /** Resolves once the pseudo-element tree exists and can be retimed. */
  readonly ready: Promise<void>;
  /** Resolves when the update callback's returned promise settles. */
  readonly updateCallbackDone: Promise<void>;
  /**
   * Pairs two elements into one morph: the first carries a `view-transition-name`
   * into the old snapshot, and the update callback moves that name onto the
   * second before the new snapshot — so the browser animates the first into the
   * second instead of treating them as unrelated boxes. Call it synchronously
   * after {@link animateView}, before the update renders.
   *
   * `name` defaults to a generated unique ident, which is what allows several
   * pairs in one transition. Pass a shared name when CSS has to target the
   * pair's pseudo-elements (`::view-transition-old(name)`) — the caller then
   * owns uniqueness across concurrent transitions. Names are released back to
   * `none` when the transition settles.
   */
  add(oldElement: Element, newElement: Element, name?: string): this;
  /** Jumps straight to the new state, skipping the animation. */
  skipAnimation(): void;
}

/** The platform call, typed loosely because support is the feature being detected. */
type ViewTransitionRunner = (update: () => void | Promise<void>) => {
  readonly finished: Promise<void>;
  readonly ready: Promise<void>;
  readonly updateCallbackDone: Promise<void>;
  skipTransition(): void;
};

let pairCounter = 0;

function setTransitionName(element: Element, name: string): void {
  (element as HTMLElement).style.setProperty("view-transition-name", name);
}

/**
 * Runs `update` inside a native view transition. Where the platform has no
 * `startViewTransition`, the update still runs and every promise resolves —
 * the caller gets the end state either way, which is the graceful-degradation
 * contract Motion's own wrapper keeps.
 */
export function animateView(
  update: () => void | Promise<void>,
  options?: ViewTransitionOptions,
): ViewTransition {
  const doc = globalThis.document as
    | (Document & { startViewTransition?: ViewTransitionRunner })
    | undefined;

  // Assigned by whichever branch runs; add() can only be called after this
  // function returns, so the closure always sees the finished handle.
  let handle: ViewTransition;

  /**
   * Registered pairs, applied inside the update callback. The name has to move
   * old -> new between the two captures: the old element still renders in the
   * new snapshot (visibility:hidden keeps it captured), so leaving the name on
   * it would collide with the new element's — the browser aborts the whole
   * transition on a duplicate view-transition-name.
   */
  const pairs: Array<{ oldElement: Element; newElement: Element; name: string }> = [];

  const add = (oldElement: Element, newElement: Element, name?: string): ViewTransition => {
    const transitionName = name ?? "ui-view-" + String(++pairCounter);
    // The old snapshot is captured after this synchronous code but before the
    // update callback, so the name lands on the old element now; the wrapped
    // update moves it to the new element before the new snapshot.
    setTransitionName(oldElement, transitionName);
    pairs.push({ oldElement, newElement, name: transitionName });
    return handle;
  };

  /**
   * Names are per-transition state, not element state: once the transition
   * settles — finished, skipped or aborted — both elements go back to `none`,
   * so a stale name can never collide with a later pair or animate an element
   * that has nothing to do with it.
   */
  const releasePairs = (): void => {
    for (const pair of pairs) {
      setTransitionName(pair.oldElement, "none");
      setTransitionName(pair.newElement, "none");
    }
  };

  const runUpdate = (): void | Promise<void> => {
    for (const pair of pairs) {
      setTransitionName(pair.oldElement, "none");
      setTransitionName(pair.newElement, pair.name);
    }
    return update();
  };

  if (doc === undefined || typeof doc.startViewTransition !== "function") {
    // No platform transition: run the update on a microtask, like the real
    // callback's timing, and resolve every stage immediately after it. Pairing
    // still names the elements — the property is inert without the API, and a
    // caller should not have to branch on support to write the same code.
    const updateCallbackDone = Promise.resolve().then(() => runUpdate());
    const settled = updateCallbackDone.then(() => undefined, () => undefined);
    void settled.then(releasePairs);
    handle = {
      finished: settled,
      ready: settled,
      updateCallbackDone: settled,
      add,
      skipAnimation: () => {},
    };
    return handle;
  }

  const transition = doc.startViewTransition(runUpdate);
  // finished rejects on skip/abort; either way the names are done being needed.
  void transition.finished.then(releasePairs, releasePairs);

  // Retiming has to wait for `ready`: the pseudo-element animations do not
  // exist until the browser has built the transition tree.
  if (
    (options?.duration !== undefined || options?.easing !== undefined) &&
    typeof doc.getAnimations === "function"
  ) {
    void transition.ready.then(() => {
      const timing: { duration?: number; easing?: string } = {};
      if (options.duration !== undefined) timing.duration = options.duration;
      if (options.easing !== undefined) timing.easing = options.easing;
      for (const animation of doc.getAnimations()) {
        const effect = animation.effect as
          | (KeyframeEffect & { readonly pseudoElement?: string | null })
          | null;
        if (effect === null || typeof effect.pseudoElement !== "string") continue;
        effect.updateTiming(timing);
      }
    });
  }

  handle = {
    finished: transition.finished,
    ready: transition.ready,
    updateCallbackDone: transition.updateCallbackDone,
    add,
    skipAnimation: () => transition.skipTransition(),
  };
  return handle;
}
