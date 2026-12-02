// How a compound part tells its root it rendered, at any depth.
//
// A root that switches between its own markup and the host's parts decides on
// its first render from the children it can see, so server markup and the
// first client render stay deterministic. A part the host wrapped in its own
// component is invisible to that look, so every part also announces itself
// through context once it mounts; the root then renders the host's parts.
//
// Internal: not exported from any public subpath.

import { createContext, useCallback, useContext, useState } from "react";
import type { Context } from "react";
import { useIsomorphicLayoutEffect } from "./primitive";

/** Called by a mounted part; returns the call that withdraws it. */
export type AnnouncePart = () => () => void;

/** A context a root provides so its parts can announce themselves. */
export function createPartPresenceContext(): Context<AnnouncePart | null> {
  return createContext<AnnouncePart | null>(null);
}

/** The root's side: whether any part is mounted, and the announcer to provide. */
export function usePartPresence(): readonly [boolean, AnnouncePart] {
  const [count, setCount] = useState(0);
  const announce = useCallback<AnnouncePart>(() => {
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, []);
  return [count > 0, announce] as const;
}

/** The part's side: announce this part to the nearest root while mounted. */
export function useAnnouncePart(context: Context<AnnouncePart | null>): void {
  const announce = useContext(context);
  useIsomorphicLayoutEffect(() => announce?.(), [announce]);
}
