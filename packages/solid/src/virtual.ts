// A Solid primitive over the virtualizer of @bevelo/virtual. Options are one accessor; a
// count or key change reaches the engine in a render effect, so anchoring and the new
// window land in the same flush as the data that caused them. The snapshot's fields come
// back as accessors: a scroll that keeps the same window updates nothing.
//
// The scroller needs `overflow-anchor: none`; the engine keeps the view still itself.
//
// @experimental — may change in any minor release.

import { createVirtualizer } from "@bevelo/virtual";
import type { ScrollToItemOptions, VirtualItem, Virtualizer, VirtualizerOptions } from "@bevelo/virtual";
import { createMemo, createRenderEffect, onCleanup, untrack } from "solid-js";
import type { Accessor } from "solid-js";
import { storeSignal } from "./engine-signal";

export type { ScrollToItemOptions, VirtualItem, Virtualizer, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";

/** What {@link createVirtualItems} gives its template. */
export interface VirtualItems {
  /** The rendered items, keyed; render each with `data-key={item.key}` and `ref={measure}`. */
  readonly items: Accessor<readonly VirtualItem[]>;
  /** The list's size along the axis; size the spacer with it. */
  readonly total: Accessor<number>;
  readonly scrolling: Accessor<boolean>;
  readonly atEnd: Accessor<boolean>;
  /** Stable ref callback for rendered items; reads `data-key`. */
  readonly measure: (el: Element | null) => void;
  scrollToIndex(index: number, options?: ScrollToItemOptions): void;
  scrollToKey(key: string, options?: ScrollToItemOptions): void;
  scrollToOffset(offset: number, options?: { behavior?: ScrollBehavior }): void;
  scrollToEnd(options?: { behavior?: ScrollBehavior }): void;
  /** Keeps keys rendered (focus, drag) until the returned release runs. */
  retain(keys: readonly string[]): () => void;
  /** The engine handle; pass `virtualizer.source` to a dnd zone. */
  readonly virtualizer: Virtualizer;
}

/**
 * @experimental
 * Creates a virtualizer for this owner and disposes it with the owner. `options` is
 * re-read whenever a signal it reads changes. A `scroller` getter that reads a ref signal
 * binds the engine once the element exists.
 */
export function createVirtualItems(options: Accessor<VirtualizerOptions>): VirtualItems {
  const virtualizer = createVirtualizer(untrack(options));
  createRenderEffect(() => virtualizer.update(options()));
  onCleanup(() => virtualizer.dispose());
  const snapshot = storeSignal(virtualizer);
  return {
    items: createMemo(() => snapshot().items),
    total: createMemo(() => snapshot().total),
    scrolling: createMemo(() => snapshot().scrolling),
    atEnd: createMemo(() => snapshot().atEnd),
    measure: virtualizer.measure,
    scrollToIndex: virtualizer.scrollToIndex,
    scrollToKey: virtualizer.scrollToKey,
    scrollToOffset: virtualizer.scrollToOffset,
    scrollToEnd: virtualizer.scrollToEnd,
    retain: virtualizer.retain,
    virtualizer,
  };
}
