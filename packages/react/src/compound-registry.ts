// Presence and collection registries a compound root uses to learn which parts
// the host rendered, at any depth below it.
//
// A root reads its collection from its own children first: that walk is the
// list on the server and on the first client render. A part nested inside a
// host component is invisible to the walk, so every collection part also
// registers itself through context once mounted; when the registered list
// differs from the walk, the registered list (in document order) wins.
//
// Internal: not exported from any public subpath.

import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import type { RefObject } from "react";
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

/** An entry a collection part registers: plain data, compared field by field. */
export type CollectionEntry = { readonly value: string };

/** Adds an entry, with a getter for the element that fixes its document position; returns the removal. */
export type RegisterEntry<T extends CollectionEntry> = (entry: T, node: () => Element | null) => () => void;

export interface Collection<T extends CollectionEntry> {
  /** The registered entries when they differ from the walk, else the walk. Stable until its content changes. */
  readonly items: readonly T[];
  /** Handed to the parts through context. */
  readonly register: RegisterEntry<T>;
  /**
   * The list as of the last flush, read outside render: in a layout effect
   * declared after `useCollection`, or in a controller method.
   */
  readonly current: () => readonly T[];
}

interface Registration<T> {
  readonly entry: T;
  readonly node: () => Element | null;
}

function sameEntry(a: CollectionEntry, b: CollectionEntry): boolean {
  const left = a as unknown as Readonly<Record<string, unknown>>;
  const right = b as unknown as Readonly<Record<string, unknown>>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.is(left[key], right[key]));
}

export function sameEntries(a: readonly CollectionEntry[], b: readonly CollectionEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => sameEntry(entry, b[index] as CollectionEntry));
}

function documentOrder(a: Registration<unknown>, b: Registration<unknown>): number {
  const left = a.node();
  const right = b.node();
  if (left === null || right === null || left === right) return 0;
  // eslint-disable-next-line no-bitwise
  return left.compareDocumentPosition(right) & 4 /* DOCUMENT_POSITION_FOLLOWING */ ? -1 : 1;
}

/**
 * The collection a compound root feeds its core primitive.
 *
 * `walked` is what the root found in its own children; it must be memoized on
 * those children. Registrations made while the root mounts are flushed in the
 * root's layout effect; a part that mounts or changes later re-renders the
 * root once. The root re-renders with a new list only when the content
 * changed, so a walk that already saw every part costs nothing extra.
 */
export function useCollection<T extends CollectionEntry>(walked: readonly T[]): Collection<T> {
  const registrations = useRef(new Map<object, Registration<T>>());
  const [registered, setRegistered] = useState<readonly T[] | null>(null);
  const [, bump] = useReducer((count: number) => count + 1, 0);
  const sync = useRef({ mounted: false, dirty: false, flushed: walked as readonly T[] | null, list: walked });

  const register = useCallback<RegisterEntry<T>>((entry, node) => {
    const key = {};
    const s = sync.current;
    registrations.current.set(key, { entry, node });
    s.dirty = true;
    if (s.mounted) bump();
    return () => {
      registrations.current.delete(key);
      s.dirty = true;
      if (s.mounted) bump();
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    const s = sync.current;
    s.mounted = true;
    if (!s.dirty && s.flushed === walked) return;
    s.dirty = false;
    s.flushed = walked;
    const list = [...registrations.current.values()].sort(documentOrder).map((r) => r.entry);
    const next = list.length === 0 || sameEntries(list, walked) ? null : list;
    s.list = next ?? walked;
    setRegistered((previous) =>
      previous === next || (previous !== null && next !== null && sameEntries(previous, next)) ? previous : next,
    );
  });
  useIsomorphicLayoutEffect(
    () => () => {
      sync.current.mounted = false;
    },
    [],
  );

  const items = registered ?? walked;
  const current = useCallback(() => sync.current.list, []);
  return useMemo(() => ({ items, register, current }), [items, register, current]);
}

/**
 * Registers a collection part with its root for as long as it is mounted.
 *
 * Returns the ref the part attaches to its element, which places the entry in
 * document order; a part with no element of its own leaves it unattached and
 * keeps its mount order. The entry is data: it re-registers when its
 * serialized fields change.
 */
export function useCollectionItem<T extends CollectionEntry, E extends Element = HTMLElement>(
  register: RegisterEntry<T> | undefined,
  entry: T,
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  const latest = useRef(entry);
  const version = useRef(0);
  if (!sameEntry(latest.current, entry)) {
    latest.current = entry;
    version.current += 1;
  }
  useIsomorphicLayoutEffect(() => register?.(latest.current, () => ref.current), [register, version.current]);
  return ref;
}
