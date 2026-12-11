// A React hook over the live virtualizer. One `createVirtualizer` per mount; the latest
// options reach it after every commit, and the snapshot is read through
// useSyncExternalStore, so a scroll renders only when the window changes. A server render
// and the first client render compute the window from `initialRect`.
//
// @experimental — may change in any minor release.

import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { createVirtualizer } from "@bevelo/virtual";
import type { Virtualizer, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";
import { useEngine } from "./engine";

export type { ScrollToItemOptions, VirtualItem, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";

/** The snapshot to render from, plus the handle's stable methods. */
export interface VirtualizerHandle
  extends VirtualSnapshot,
    Pick<Virtualizer, "measure" | "scrollToIndex" | "scrollToKey" | "scrollToOffset" | "scrollToEnd" | "retain" | "source"> {}

/**
 * Windows a list. Put `measure` as the ref of every rendered item, with `data-key` set to
 * the item's key. Pass `source` to a dnd zone to drag over rows that are not mounted.
 */
export function useVirtualizer(options: VirtualizerOptions): VirtualizerHandle {
  // Created unbound: the scroller is a ref that render cannot read, and an engine bound in
  // render would listen before React knows it exists. The first commit binds it.
  const list = useEngine(() => createVirtualizer({ ...options, scroller: null, element: null }));
  useLayoutEffect(() => {
    list.update(options);
    // Layout effects run in child-first order. The microtask still runs before paint, but after
    // the ancestor's ref has attached; `connect` is cheap when the binding is already current.
    queueMicrotask(list.connect);
  });
  const snapshot = useSyncExternalStore(list.subscribe, list.get, list.get);
  return useMemo(() => {
    const { measure, scrollToIndex, scrollToKey, scrollToOffset, scrollToEnd, retain, source } = list;
    return { ...snapshot, measure, scrollToIndex, scrollToKey, scrollToOffset, scrollToEnd, retain, source };
  }, [list, snapshot]);
}
