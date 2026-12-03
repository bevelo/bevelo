// A Vue composable over `@bevelo/virtual`'s `createVirtualizer`. The engine is created once
// per scope; options are a value, a ref or a getter, and a reactive change (a new count, a
// mounted template ref) reaches it through `update` before the next render. Each snapshot
// field is its own shallowRef, so a scroll that leaves `total` alone does not touch it.
//
// @experimental — may change in any minor release.

import { onScopeDispose, toValue, watch } from "vue";
import type { MaybeRefOrGetter, ShallowRef } from "vue";
import { createVirtualizer } from "@bevelo/virtual";
import type { ScrollToItemOptions, Virtualizer, VirtualItem, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";
import { elementOf, storeRef } from "./engine-refs";
import type { ElementRef } from "./engine-refs";

export type { ElementRef } from "./engine-refs";
export type { ScrollToItemOptions, VirtualItem, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";

/** What `useVirtualizer` returns: the snapshot as refs, plus the engine's commands. */
export interface VirtualizerBinding {
  /** The rows to render, each with `key`, `index`, `start`, `size`, `lane`, `sticky`, `retained`. */
  readonly items: Readonly<ShallowRef<readonly VirtualItem[]>>;
  readonly range: Readonly<ShallowRef<VirtualSnapshot["range"]>>;
  /** Content length along the axis, padding included. */
  readonly total: Readonly<ShallowRef<number>>;
  readonly scrolling: Readonly<ShallowRef<boolean>>;
  readonly atEnd: Readonly<ShallowRef<boolean>>;
  /** Bind as `:ref="measure"` on each row that carries `data-key`; its size is observed by key. */
  readonly measure: ElementRef;
  scrollToIndex(index: number, options?: ScrollToItemOptions): void;
  scrollToKey(key: string, options?: ScrollToItemOptions): void;
  scrollToOffset(offset: number, options?: { behavior?: ScrollBehavior }): void;
  scrollToEnd(options?: { behavior?: ScrollBehavior }): void;
  /** Keeps `keys` rendered outside the window until the returned release runs. */
  retain(keys: readonly string[]): () => void;
  /** Every row as a track, mounted or not: a drop zone's `source`. */
  readonly source: Virtualizer["source"];
}

/** Windows a long list on a scroller for this scope, and disposes it with the scope. */
export function useVirtualizer(options: MaybeRefOrGetter<VirtualizerOptions>): VirtualizerBinding {
  const v = createVirtualizer(toValue(options));
  watch(() => toValue(options), (next) => v.update(next));
  onScopeDispose(() => v.dispose());
  const field = <K extends keyof VirtualSnapshot>(name: K) => storeRef(v, (s) => s[name]);
  return {
    items: field("items"),
    range: field("range"),
    total: field("total"),
    scrolling: field("scrolling"),
    atEnd: field("atEnd"),
    measure: (value) => v.measure(elementOf(value)),
    scrollToIndex: v.scrollToIndex,
    scrollToKey: v.scrollToKey,
    scrollToOffset: v.scrollToOffset,
    scrollToEnd: v.scrollToEnd,
    retain: v.retain,
    source: v.source,
  };
}
