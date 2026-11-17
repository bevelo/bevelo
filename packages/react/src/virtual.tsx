// A virtualizer for React, in the shape a host already writes.
//
// The engine is `@ui-kit/virtual`: `createVirtualizer` binds the pure range maths to a
// scroller, coalesces scroll into one frame, and measures the rows a host hands it. What this
// hook adds is lifetime and React's render loop — one virtualizer per component, disposed with
// it, and a state update on every range change.
//
// The API is deliberately the reference's, because a host migrating from TanStack Virtual
// should change an import and keep its component:
//
//   const virtualizer = useVirtualizer({ count, getScrollElement, estimateSize })
//   virtualizer.getVirtualItems()   // [{ index, start, size, key, lane }]
//   virtualizer.getTotalSize()
//   virtualizer.measureElement      // a ref for every rendered row
//   virtualizer.scrollToIndex(i)
//
// Three differences, each stated rather than hidden:
//
// - `getScrollElement` is a getter, not a ref object: the engine binds to the element, and a
//   ref whose identity changes per render would re-bind on every render.
// - `getVirtualItems` reports `start` per row and `lane` per item, so a grid host writes one
//   translate per row and lays the lanes out itself.
// - The first render returns an empty list. The engine's contract is that the caller decides
//   when to ask for the first window — it has not seen a scroll position, and a window invented
//   before the element exists is one the host would immediately have to correct.
//
// @stable — follows semver.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createVirtualizer } from "@ui-kit/virtual";
import type { Range, Virtualizer, VirtualizerAlign } from "@ui-kit/virtual";
import { createScheduler } from "@ui-kit/motion";

/** What one rendered item is, as the host reads it. */
export interface VirtualItem {
  /** Position in the data. */
  readonly index: number;
  /** Pixel offset of the item's row from the top of the list. */
  readonly start: number;
  /** The row's height: the tallest item in it when `lanes` is more than one. */
  readonly size: number;
  /** Stable key: the index, unless `getItemKey` says otherwise. */
  readonly key: string | number;
  /** Which lane the item sits in, counting from zero. */
  readonly lane: number;
}

/** Everything the hook takes. The names are the reference's. */
export interface UseVirtualizerOptions {
  /** How many items the data has. */
  readonly count: number;
  /** The scroller. Called once when the hook subscribes, so it may return null before mount. */
  readonly getScrollElement: () => HTMLElement | null;
  /** Row height, or a per-index estimate while nothing has been measured. */
  readonly estimateSize: (index: number) => number;
  /** Extra rows rendered above and below the window. */
  readonly overscan?: number;
  /** How many items share a row. Defaults to 1. */
  readonly lanes?: number;
  /** A stable key per item; the index when absent. */
  readonly getItemKey?: (index: number) => string | number;
}

/** What the hook returns. */
export interface ReactVirtualizer {
  getVirtualItems(): readonly VirtualItem[];
  getTotalSize(): number;
  /** The ref to put on every rendered row. The element needs `data-index`. */
  measureElement(element: Element | null): void;
  scrollToIndex(index: number, align?: VirtualizerAlign): void;
  /** Re-measures after the data changed size without a scroll. */
  measure(): void;
  /** Drops one item's measured height, for content that changed in place. */
  forget(key: string | number): void;
}

/** A virtualised list for React. */
export function useVirtualizer(options: UseVirtualizerOptions): ReactVirtualizer {
  const { overscan, lanes, getItemKey } = options;
  // Options are read through a ref so an inline `estimateSize` arrow does not rebuild the
  // virtualizer on every render — a rebuild would drop every measurement it holds.
  const latest = useRef(options);
  latest.current = options;

  const [range, setRange] = useState<Range>({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
  const virtualizerRef = useRef<Virtualizer | null>(null);
  const [, bump] = useState(0);

  const measureElement = useCallback((element: Element | null) => {
    const virtualizer = virtualizerRef.current;
    if (virtualizer === null || element === null) return;
    virtualizer.measureElement(element);
    // A measurement changes the total and possibly the window; the store's own update()
    // moves the range, and this is what re-renders so the new offsets reach the DOM.
    bump((value) => value + 1);
  }, []);

  // Bound once, on mount. The getter is read through `latest`, not as a dependency: a host
  // writes `() => ref.current`, which is a new function every render, and depending on it
  // would tear down and rebuild the virtualizer — and every measurement it holds — once per
  // render. That is the loop this hook had on its first version.
  useEffect(() => {
    const element = latest.current.getScrollElement();
    if (element === null) return undefined;
    const virtualizer = createVirtualizer(element, {
      count: () => latest.current.count,
      itemSize: (index: number) => latest.current.estimateSize(index),
      onRange: (next: Range) => setRange(next),
      scheduler: createScheduler(),
      ...(overscan === undefined ? {} : { overscan }),
      ...(lanes === undefined ? {} : { lanes }),
      // The engine keys measurements by this, so a reorder keeps every height. Without it a
      // row's size would describe whatever index it used to occupy.
      ...(getItemKey === undefined ? {} : { getItemKey }),
    });
    virtualizerRef.current = virtualizer;
    // The first window is the caller's decision, per the engine's contract.
    virtualizer.update();
    return () => {
      virtualizer.destroy();
      virtualizerRef.current = null;
    };
  }, [overscan, lanes, getItemKey]);

  const items = useMemo<readonly VirtualItem[]>(() => {
    const laneCount = lanes === undefined || lanes < 1 ? 1 : Math.floor(lanes);
    const sizes = sizesFor(range, latest.current.estimateSize, virtualizerRef.current);
    const out: VirtualItem[] = [];
    let rowTop = range.offset;
    let rowIndex = laneCount === 1 ? range.start : Math.floor(range.start / laneCount) * laneCount;
    while (rowIndex < range.end) {
      const rowSize = sizes.rowSize(rowIndex);
      for (let member = rowIndex; member < Math.min(rowIndex + laneCount, range.end); member += 1) {
        out.push({
          index: member,
          start: rowTop,
          size: rowSize,
          key: getItemKey === undefined ? member : getItemKey(member),
          lane: laneCount === 1 ? 0 : member % laneCount,
        });
      }
      rowTop += rowSize;
      rowIndex += laneCount;
    }
    return out;
  }, [range, lanes, getItemKey]);

  return {
    getVirtualItems: () => items,
    getTotalSize: () => range.total,
    measureElement,
    scrollToIndex: (index, align) => virtualizerRef.current?.scrollToIndex(index, align),
    measure: () => virtualizerRef.current?.update(),
    forget: (key) => {
      virtualizerRef.current?.forget(key);
      bump((value) => value + 1);
    },
  };
}

/**
 * Row heights for the reported window.
 *
 * A measured row reports its real height; an unmeasured one its estimate. The tallest member
 * is the row's height, which is the same rule the range maths uses — reading it here rather
 * than asking the engine per item keeps the two answers identical instead of nearly so.
 */
function sizesFor(
  range: Range,
  estimate: (index: number) => number,
  virtualizer: Virtualizer | null,
): { rowSize(index: number): number } {
  return {
    rowSize(index: number): number {
      const measured = virtualizer?.sizeOf(index);
      return measured ?? Math.max(0, estimate(index));
    },
  };
}
