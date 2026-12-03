// React hooks over live presence: keep an element mounted until its exit has played. One
// engine per mount; `open` and the values reach it after every commit, and the snapshot is
// read through useSyncExternalStore. CSS owns the motion by default (`cssRunner`); pass
// `springRunner` from `@bevelo/motion/spring-value` for a spring.
//
// @experimental — may change in any minor release.

import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { RefCallback } from "react";
import { createPresence, createPresenceGroup } from "@bevelo/motion/presence";
import type { PresenceGroupOptions, PresenceOptions, PresenceState } from "@bevelo/motion/presence";
import { useEngine } from "./engine";

export type { PresenceGroupOptions, PresenceMode, PresenceOptions, PresenceRunner, PresenceState } from "@bevelo/motion/presence";

/** What {@link usePresence} returns. */
export interface PresenceBinding {
  /** Render the element while true; it stays true until the exit settles. */
  readonly mounted: boolean;
  readonly state: PresenceState;
  /** Put on the element; it gets `data-state` and plays each phase. */
  readonly ref: RefCallback<Element>;
}

/** One element's presence, following `open`. */
export function usePresence(open: boolean, options: PresenceOptions = {}): PresenceBinding {
  const presence = useEngine(() => createPresence(open, options));
  useLayoutEffect(() => {
    presence.update(options);
    presence.setOpen(open);
  });
  const { mounted, state } = useSyncExternalStore(presence.subscribe, presence.get, presence.get);
  const ref = useCallback<RefCallback<Element>>((el) => (el === null ? undefined : presence.attach(el)), [presence]);
  return useMemo(() => ({ mounted, state, ref }), [mounted, state, ref]);
}

/** One rendered member of {@link usePresenceGroup}. */
export interface PresenceGroupEntry<T> {
  readonly key: string;
  /** The latest value for the key; an exiting entry keeps its last value. */
  readonly value: T;
  readonly state: PresenceState;
  /** Put on the entry's element. Stable per key. */
  readonly ref: RefCallback<HTMLElement>;
}

/**
 * A keyed list's presence: render the returned entries, in order, instead of `values`.
 * Exiting entries stay until their exit settles; `mode` orders exits against enters.
 */
export function usePresenceGroup<T>(
  values: readonly T[],
  keyOf: (value: T) => string,
  options: PresenceGroupOptions = {},
): readonly PresenceGroupEntry<T>[] {
  const group = useEngine(() => {
    const created = createPresenceGroup<T>(options);
    created.sync(values, keyOf);
    return created;
  });
  useLayoutEffect(() => {
    group.update(options);
    group.sync(values, keyOf);
  });
  const snapshot = useSyncExternalStore(group.subscribe, group.get, group.get);
  const refs = useRef(new Map<string, RefCallback<HTMLElement>>());
  useLayoutEffect(() => {
    const live = new Set(snapshot.map((entry) => entry.key));
    for (const key of refs.current.keys()) if (!live.has(key)) refs.current.delete(key);
  }, [snapshot]);
  return useMemo(
    () =>
      snapshot.map((entry) => {
        let ref = refs.current.get(entry.key);
        if (ref === undefined) {
          ref = (el) => (el === null ? undefined : group.attach(entry.key, el));
          refs.current.set(entry.key, ref);
        }
        return { key: entry.key, value: entry.value, state: entry.state, ref };
      }),
    [group, snapshot],
  );
}
