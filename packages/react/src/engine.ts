// Internal: the lifetime and subscription glue the engine hooks (`./dnd`, `./virtual`,
// `./presence`) share. Not a public module.

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ReadableStore } from "@bevelo/runtime/store";

/**
 * One live engine per mount, with a stable identity across StrictMode's simulated unmount
 * while recreating a fresh instance if re-mounted after disposal (e.g. React `<Activity>`).
 */
export function useEngine<T extends { dispose(): void }>(create: () => T): T {
  const slot = useRef<{ readonly engine: T; disposed: boolean } | null>(null);
  if (slot.current === null || slot.current.disposed) {
    slot.current = { engine: create(), disposed: false };
  }
  const current = slot.current;
  const mounts = useRef(0);
  useEffect(() => {
    mounts.current += 1;
    return () => {
      mounts.current -= 1;
      queueMicrotask(() => {
        if (mounts.current === 0 && !current.disposed) {
          current.disposed = true;
          current.engine.dispose();
        }
      });
    };
  }, [current]);
  return current.engine;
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
