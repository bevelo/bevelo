// Internal: the lifetime and subscription glue the engine hooks (`./dnd`, `./virtual`,
// `./presence`) share. Not a public module.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReadableStore } from "@bevelo/runtime/store";

/**
 * One engine per mount, with a stable identity. StrictMode's simulated unmount runs the
 * cleanup and then mounts again on the same state, so disposal waits a microtask and a
 * remount in between keeps the engine alive.
 */
export function useEngine<T extends { dispose(): void }>(create: () => T): T {
  const [engine] = useState(create);
  const mounts = useRef(0);
  useEffect(() => {
    mounts.current += 1;
    return () => {
      mounts.current -= 1;
      queueMicrotask(() => {
        if (mounts.current === 0) engine.dispose();
      });
    };
  }, [engine]);
  return engine;
}

/**
 * A slice of a store. The component renders only when `equal` says the slice changed, so a
 * selector over a drag state that changes every pointer move renders nothing until its
 * answer does.
 */
export function useSelected<S, T>(store: ReadableStore<S>, select: (state: S) => T, equal: (a: T, b: T) => boolean = Object.is): T {
  const cache = useRef<{ state: S; select: (state: S) => T; value: T } | null>(null);
  const read = (): T => {
    const state = store.get();
    const last = cache.current;
    if (last !== null && last.state === state && last.select === select) return last.value;
    const next = select(state);
    const value = last !== null && equal(last.value, next) ? last.value : next;
    cache.current = { state, select, value };
    return value;
  };
  return useSyncExternalStore(store.subscribe, read, read);
}
