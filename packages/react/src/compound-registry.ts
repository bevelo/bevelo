// Presence and entry registries a compound root uses to learn which parts the
// host rendered.
//
// Internal: not exported from any public subpath.

import { useCallback, useRef, useState } from "react";
import { useIsomorphicLayoutEffect } from "./primitive";

/**
 * Whether any part has announced itself to a compound root through context.
 *
 * A root that renders a default part when the host leaves one out reads
 * `present`; the host's part, at any depth, calls `useAnnounce(announce)`.
 * Announcements land after mount, so a root that must match server markup
 * combines `present` with what it can see in its own children.
 */
export function usePresence(): { readonly present: boolean; readonly announce: () => () => void } {
  const [count, setCount] = useState(0);
  const announce = useCallback(() => {
    setCount((current) => current + 1);
    return () => setCount((current) => current - 1);
  }, []);
  return { present: count > 0, announce };
}

/** Announces the calling part to the root that handed out `announce`, for as long as it is mounted. */
export function useAnnounce(announce: (() => () => void) | undefined): void {
  useIsomorphicLayoutEffect(() => announce?.(), [announce]);
}

/** An entry a collection part registers: keyed by `value`, compared field by field. */
type RegisteredEntry = { readonly value: string };

function sameEntry(a: RegisteredEntry, b: RegisteredEntry): boolean {
  const left = a as unknown as Readonly<Record<string, unknown>>;
  const right = b as unknown as Readonly<Record<string, unknown>>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.is(left[key], right[key]));
}

/**
 * Collection entries that parts register through context.
 *
 * A root reads its collection from its own children on the first render, so the
 * server markup has every item it can see. An item nested inside another
 * component is invisible to that walk; it registers here once it mounts, and
 * `withRegistered` appends it after the walked entries, so it gets an index on
 * the next render.
 */
export function useEntryRegistry<T extends RegisteredEntry>(): {
  readonly register: (entry: T) => () => void;
  readonly withRegistered: (walked: readonly T[]) => readonly T[];
} {
  const [entries, setEntries] = useState<ReadonlyMap<string, T>>(() => new Map());
  const register = useCallback((entry: T) => {
    setEntries((current) => {
      const previous = current.get(entry.value);
      if (previous !== undefined && sameEntry(previous, entry)) return current;
      return new Map(current).set(entry.value, entry);
    });
    return () =>
      setEntries((current) => {
        if (!current.has(entry.value)) return current;
        const next = new Map(current);
        next.delete(entry.value);
        return next;
      });
  }, []);
  const withRegistered = useCallback(
    (walked: readonly T[]): readonly T[] => {
      if (entries.size === 0) return walked;
      const seen = new Set(walked.map((entry) => entry.value));
      const extra = [...entries.values()].filter((entry) => !seen.has(entry.value));
      return extra.length === 0 ? walked : [...walked, ...extra];
    },
    [entries],
  );
  return { register, withRegistered };
}

/**
 * Registers a collection entry with its root. `walked` is true when the root
 * already found the entry in its children; such an entry skips registration, so
 * the common case costs no extra render.
 */
export function useRegisterEntry<T extends RegisteredEntry>(
  register: ((entry: T) => () => void) | undefined,
  entry: T,
  walked: boolean,
): void {
  // The entry is a new object every render; its serialized fields stand for it.
  const key = JSON.stringify(entry);
  const latest = useRef(entry);
  latest.current = entry;
  useIsomorphicLayoutEffect(() => {
    if (walked || register === undefined) return;
    return register(latest.current);
  }, [register, walked, key]);
}
