// A Solid primitive over the virtualizer of @bevelo/virtual. Options are one accessor; a
// count or key change reaches the engine in a render effect, so anchoring and the new
// window land in the same flush as the data that caused them.
//
// The engine publishes fresh item objects every frame that moves the window. `<For>` keys
// rows by identity, so the primitive hands out one row object per key for as long as the
// key stays rendered, with its geometry as accessors: a scroll mounts only the rows that
// enter, and a prepend that shifts every index re-renders no row.
//
// The scroller needs `overflow-anchor: none`; the engine keeps the view still itself.
//
// @experimental — may change in any minor release.

import { createVirtualizer } from "@bevelo/virtual";
import type { ScrollToItemOptions, VirtualItem, Virtualizer, VirtualizerOptions } from "@bevelo/virtual";
import { createMemo, createRenderEffect, createSignal, onCleanup, untrack } from "solid-js";
import type { Accessor, Setter } from "solid-js";
import { storeSignal } from "./engine-signal";

export type { ScrollToItemOptions, VirtualItem, Virtualizer, VirtualizerOptions, VirtualSnapshot } from "@bevelo/virtual";

/** One rendered row. The object is stable for its key; its geometry follows the engine. */
export interface VirtualRow {
  readonly key: string;
  readonly index: Accessor<number>;
  /** Start of the row along the axis, list-relative. */
  readonly start: Accessor<number>;
  readonly size: Accessor<number>;
  readonly lane: Accessor<number>;
  readonly sticky: Accessor<boolean>;
  /** Rendered only because of `retain()`. */
  readonly retained: Accessor<boolean>;
}

/** What {@link createVirtualItems} gives its template. */
export interface VirtualItems {
  /** The rendered rows in index order; render each with `data-key={row.key}` and `ref={measure}`. */
  readonly rows: Accessor<readonly VirtualRow[]>;
  /** The list's size along the axis; size the spacer with it. */
  readonly total: Accessor<number>;
  readonly scrolling: Accessor<boolean>;
  readonly atEnd: Accessor<boolean>;
  /** Stable ref callback for rendered rows; reads `data-key`. */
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

const sameItem = (a: VirtualItem, b: VirtualItem): boolean =>
  a.index === b.index && a.start === b.start && a.size === b.size && a.lane === b.lane && a.sticky === b.sticky && a.retained === b.retained;

function rowOf(item: VirtualItem): { readonly row: VirtualRow; readonly set: Setter<VirtualItem> } {
  const [get, set] = createSignal(item, { equals: sameItem });
  return {
    row: {
      key: item.key,
      index: () => get().index,
      start: () => get().start,
      size: () => get().size,
      lane: () => get().lane,
      sticky: () => get().sticky,
      retained: () => get().retained,
    },
    set,
  };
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
  let cache = new Map<string, ReturnType<typeof rowOf>>();
  const rows = createMemo(() => {
    const next = new Map<string, ReturnType<typeof rowOf>>();
    const out = snapshot().items.map((item) => {
      let entry = cache.get(item.key);
      if (entry === undefined) entry = rowOf(item);
      else entry.set(item);
      next.set(item.key, entry);
      return entry.row;
    });
    cache = next;
    return out;
  });
  return {
    rows,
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
