// Virtualization for Svelte 5: `@bevelo/virtual`'s `createVirtualizer` behind a rune helper.
//
// `useVirtualizer` returns the current window as getters backed by `$state` plus the engine's
// imperative calls. `options` is a getter, passed to `update` in an `$effect` whenever what it
// reads changes: the count, every key, and a `scroller` getter over a `bind:this` element all
// count. Rendered items carry `data-key` and `{@attach list.measure}`. A drop zone reads
// `list.source` to drag rows that are not mounted. The window is computed during a server
// render from `initialRect`; nothing subscribes there.
//
// @experimental — may change in any minor release.

import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import type { TrackSource } from "@bevelo/runtime/scroll";
import { createVirtualizer } from "@bevelo/virtual";
import type { ScrollToItemOptions, VirtualizerOptions, VirtualItem, VirtualSnapshot } from "@bevelo/virtual";
import { fromStore } from "./engine-state.svelte.js";

export type { Range, ScrollToItemOptions, VirtualizerOptions, VirtualItem, VirtualSnapshot } from "@bevelo/virtual";

/** What `useVirtualizer` returns: the snapshot fields (reactive) and the engine's calls. */
export interface VirtualizerState extends VirtualSnapshot {
  /** `{@attach list.measure}` on every rendered item; its `data-key` names the size it reports. */
  readonly measure: Attachment<Element>;
  scrollToIndex(index: number, options?: ScrollToItemOptions): void;
  scrollToKey(key: string, options?: ScrollToItemOptions): void;
  /** Scrolls to a list-relative offset. */
  scrollToOffset(offset: number, options?: { behavior?: ScrollBehavior }): void;
  scrollToEnd(options?: { behavior?: ScrollBehavior }): void;
  /** Keeps these keys rendered until the returned release runs (focus, drag); ref-counted. */
  retain(keys: readonly string[]): () => void;
  /** The track a dnd zone reads: every row, mounted or not. */
  readonly source: TrackSource;
}

/** Creates a virtualizer for this component's lifetime; it disposes on unmount. */
export function useVirtualizer(options: () => VirtualizerOptions): VirtualizerState {
  const v = createVirtualizer(untrack(options));
  $effect(() => v.update(options()));
  $effect(() => () => v.dispose());
  const snapshot = fromStore(v, (state) => state);
  const measure: Attachment<Element> = (el) => {
    v.measure(el);
    return () => v.measure(null);
  };
  return {
    get items(): readonly VirtualItem[] {
      return snapshot.current.items;
    },
    get range() {
      return snapshot.current.range;
    },
    get total() {
      return snapshot.current.total;
    },
    get scrolling() {
      return snapshot.current.scrolling;
    },
    get atEnd() {
      return snapshot.current.atEnd;
    },
    measure,
    scrollToIndex: v.scrollToIndex,
    scrollToKey: v.scrollToKey,
    scrollToOffset: v.scrollToOffset,
    scrollToEnd: v.scrollToEnd,
    retain: v.retain,
    source: v.source,
  };
}
