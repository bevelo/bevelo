// The environment: one matchMedia listener for the whole tree, plus viewport and
// pixel ratio. A component that reads matchMedia itself is a component that can
// disagree with the rest of the app.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Environment, Size } from "./types";

/** The query every reduced-motion decision in the app reads. */
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * What a media-query change handler reads. Narrower than `MediaQueryListEvent` on
 * purpose: the deprecated `addListener` API passes the `MediaQueryList` itself, and
 * one handler that reads `matches` serves both.
 */
interface MediaChangeLike {
  readonly matches: boolean;
}

const noop = (): void => {};

/**
 * Creates the environment. `win` decides which window is read; defaults to the
 * global one.
 */
export function createEnvironment(win?: Window): Environment {
  const view = win ?? globalWindow();
  if (view === null) return createInertEnvironment();

  // One query, opened here and never again. Rejected alternative: a query per
  // consumer, which is what the five call sites did — it works until two of them
  // read at different moments and disagree about the same preference.
  const query = openReducedMotionQuery(view);
  const usesEventTarget = query !== null && typeof query.addEventListener === "function";
  const listeners = new Set<(reduced: boolean) => void>();
  // The cached answer. It is only ever refreshed by the query's change event, so a
  // reader inside a frame sees the same value as every other reader in that frame.
  let reduced = query !== null && query.matches;
  let viewportCache: Size | null = null;
  let disposed = false;

  // Snapshot before notifying: a listener may unsubscribe itself (or a sibling)
  // from inside the callback. Rejected alternative: iterate the live Set, where
  // deleting the next entry silently skips a listener.
  const onMediaChange = (event: MediaChangeLike): void => {
    reduced = event.matches;
    for (const listener of [...listeners]) listener(reduced);
  };

  // Invalidate, do not measure: the resize handler runs during a resize storm and
  // the next `viewport()` caller is the one that reads layout. Rejected
  // alternative: read innerWidth here and pay a forced layout per resize event.
  const onResize = (): void => {
    viewportCache = null;
  };

  if (query !== null) {
    // Safari < 14 (and older jsdom builds) only have the deprecated pair.
    // Detected once, so add and remove always go through the same API.
    if (usesEventTarget) query.addEventListener("change", onMediaChange);
    else query.addListener(onMediaChange);
  }
  view.addEventListener("resize", onResize, { passive: true });

  return {
    reducedMotion: (): boolean => reduced,
    onReducedMotionChange(listener: (reduced: boolean) => void): () => void {
      // A disposed environment is inert: subscribing after teardown must not leave
      // a listener that can never be notified or unsubscribed from the outside.
      if (disposed) return noop;
      // No call on subscribe: `reducedMotion()` is the current answer, and a
      // synchronous notification from a subscribe call is how a React effect ends
      // up updating state during render. Rejected alternative: firing once on
      // subscribe, which every subscriber would then have to guard against.
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    viewport(): Size {
      if (viewportCache === null) {
        viewportCache = { width: view.innerWidth, height: view.innerHeight };
      }
      // A copy, not the cache: a caller that writes to the result must not corrupt
      // every later read.
      return { width: viewportCache.width, height: viewportCache.height };
    },
    dpr(): number {
      // `|| 1` as the contract says, but spelled out so 0 and NaN also land on 1:
      // a 0 ratio would divide a length by zero in the renderer.
      const ratio = view.devicePixelRatio;
      return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      if (query !== null) {
        if (usesEventTarget) query.removeEventListener("change", onMediaChange);
        else query.removeListener(onMediaChange);
      }
      view.removeEventListener("resize", onResize);
    },
  };
}

/**
 * The environment a surface with no window reports: SSR, a worker, a CLI test. It
 * is a real object, not a throw, because the server renders the same components
 * the browser does. Rejected alternative: `if (typeof window === "undefined")`
 * at every call site, which is the same check copied five times.
 */
function createInertEnvironment(): Environment {
  return {
    reducedMotion: (): boolean => false,
    onReducedMotionChange: (): (() => void) => noop,
    viewport: (): Size => ({ width: 0, height: 0 }),
    dpr: (): number => 1,
    dispose: noop,
  };
}

/** Opens the reduced-motion query, or reports that this window has none. */
function openReducedMotionQuery(view: Window): MediaQueryList | null {
  // matchMedia is absent in a worker, in a test double and in some embedded
  // webviews; a missing query is "no preference", never a throw. The call itself is
  // guarded too, because a detached window's matchMedia is allowed to throw.
  if (typeof view.matchMedia !== "function") return null;
  try {
    return view.matchMedia(REDUCED_MOTION_QUERY);
  } catch {
    return null;
  }
}

/**
 * The global window, or none. Read off `globalThis` rather than with `typeof
 * window`: a free `window` reference throws a ReferenceError in Node and in a
 * worker, and this module must import cleanly on a server.
 */
function globalWindow(): Window | null {
  const holder: { window?: Window } = globalThis;
  return holder.window ?? null;
}

export type { Environment };
