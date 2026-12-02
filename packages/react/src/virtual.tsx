// A virtualizer for React, in the shape a host already writes.
//
// The engine is `@bevelo/virtual`: `createVirtualizer` binds the pure range maths to a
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
// Four differences, each stated rather than hidden:
//
// - `getScrollElement` is a getter, not a ref object: the engine binds to the element, and a
//   ref whose identity changes per render would re-bind on every render.
// - `getVirtualItems` reports `start` per row and `lane` per item, so a grid host writes one
//   translate per row and lays the lanes out itself.
// - The first render returns an empty list. The engine's contract is that the caller decides
//   when to ask for the first window — it has not seen a scroll position, and a window invented
//   before the element exists is one the host would immediately have to correct.
// - `rangeExtractor` may add indices outside the window, and its answer is sorted and
//   de-duplicated. The reference's extractor is handed the whole virtualizer; this one gets
//   `{ range, count }`, which is all a keep-mounted or sticky-header policy needs and which
//   cannot be used to recurse back into the window.
//
// `useWindowVirtualizer` is the same engine with the document as the scroller. It is a second
// entry point rather than an option because the "element" is the whole page: there is no
// element to bind to, the offsets are in document coordinates, and the scroll listener belongs
// on `window`. Faking that with a synthetic element would have meant inventing a scrollTop the
// platform already owns.
//
// @stable — follows semver.

import { useCallback, useEffect, useRef, useState } from "react";
import { createVirtualizer } from "@bevelo/virtual";
import type {
  Range,
  RangeExtractor,
  Virtualizer,
  VirtualizerAlign,
  VirtualizerFollowOnAppend,
} from "@bevelo/virtual";
import { createScheduler } from "@bevelo/motion";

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
  /** Scroll along the horizontal axis instead of the vertical one. */
  readonly horizontal?: boolean;
  /**
   * Pixels of content above the list inside the same scroller — a header, a toolbar.
   *
   * A reader is accepted, because the common case is `element.offsetTop`, which is only known
   * after layout. It is read once per range, so a `() => listRef.current?.offsetTop ?? 0` is
   * the intended shape.
   */
  readonly scrollMargin?: number | (() => number);
  /** Sticky chrome covering the top of the viewport; see the engine's option. */
  readonly scrollPaddingStart?: number;
  /** Sticky chrome covering the bottom of the viewport. */
  readonly scrollPaddingEnd?: number;
  /**
   * `"end"` pins an at-end viewport while the content's total grows — the chat
   * contract. `"start"` (the default) is the plain list. Bound when the engine is
   * created, like `scrollPaddingEnd`, so changing it does not rebuild measurements.
   */
  readonly anchorTo?: "start" | "end";
  /**
   * Scroll to the end when items are appended while the viewport is already at the
   * end. `true`/`"auto"`/`"instant"` land instantly; `"smooth"` animates where the
   * platform offers it. Bound at engine creation, like `anchorTo`.
   */
  readonly followOnAppend?: VirtualizerFollowOnAppend;
  /** Pixel distance from the end that counts as "at the end". Defaults to 1. */
  readonly scrollEndThreshold?: number;
  /** Adjusts scroll when measured items above the viewport resize. Defaults to false. */
  readonly maintainScrollPosition?: boolean;
  /**
   * Which indices to render. The default is the window itself.
   *
   * `withStickyIndices([0])` from `@bevelo/virtual` is the pinned-header policy; a host with
   * a focused row passes its own. The answer is sorted and de-duplicated by the hook, so an
   * extractor may union its extras with `range` without caring.
   */
  readonly rangeExtractor?: RangeExtractor;
}

/** What the hook returns. */
export interface ReactVirtualizer {
  /**
   * The items to render, ascending by index.
   *
   * Without a `rangeExtractor` this is the window, item by item. With one it may include
   * indices outside the window, which is what keeps a pinned header mounted.
   */
  getVirtualItems(): readonly VirtualItem[];
  getTotalSize(): number;
  /** The ref to put on every rendered row. The element needs `data-index`. */
  measureElement(element: Element | null): void;
  scrollToIndex(index: number, align?: VirtualizerAlign): void;
  /** Scrolls to a pixel offset inside the list. */
  scrollToOffset(offset: number): void;
  /** Pixel offset of one item from the list's start. */
  offsetOf(index: number): number;
  /** The item at a pixel offset from the list's start. */
  indexAt(offset: number): number;
  /** Pixels between the viewport's bottom edge and the end of the list. */
  getDistanceFromEnd(): number;
  /** Whether the viewport is within `scrollEndThreshold` of the end. */
  isAtEnd(threshold?: number): boolean;
  /** Scrolls so the end of the list sits at the bottom of the viewport. */
  scrollToEnd(): void;
  /** Re-measures after the data changed size without a scroll. */
  measure(): void;
  /** Drops one item's measured height, for content that changed in place. */
  forget(key: string | number): void;
}

/**
 * A virtualised list for React.
 *
 * Measurement is keyed by `getItemKey` when given, so an insert at the top does not move every
 * height down one row. That is the one behaviour that matters most in practice and the one
 * the reference leaves to the host's `data-index` discipline.
 */
export function useVirtualizer(options: UseVirtualizerOptions): ReactVirtualizer {
  const { overscan, lanes, getItemKey, horizontal, rangeExtractor } = options;
  const marginKey = describeMargin(options.scrollMargin);
  // Options are read through a ref so an inline `estimateSize` arrow does not rebuild the
  // virtualizer on every render — a rebuild would drop every measurement it holds.
  const latest = useRef(options);
  latest.current = options;
  // The extractor is read through its own ref too: an inline closure is the normal way to
  // write one, and depending on its identity would re-render the host on every frame.
  const extractor = useRef(rangeExtractor);
  extractor.current = rangeExtractor;
  const keyReader = useRef(getItemKey);
  keyReader.current = getItemKey;

  const [range, setRange] = useState<Range>({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
  const virtualizerRef = useRef<Virtualizer | null>(null);
  const [, bump] = useState(0);

  const measureElement = useCallback((element: Element | null) => {
    const virtualizer = virtualizerRef.current;
    if (virtualizer === null || element === null) return;
    const beforeTotal = virtualizer.getTotalSize();
    const rawIndex = element instanceof HTMLElement ? element.dataset["index"] : undefined;
    const parsedIndex = rawIndex === undefined ? Number.NaN : Number(rawIndex);
    const beforeSize = Number.isFinite(parsedIndex) ? virtualizer.sizeOf(parsedIndex) : undefined;
    virtualizer.measureElement(element);
    const afterTotal = virtualizer.getTotalSize();
    const afterSize = Number.isFinite(parsedIndex) ? virtualizer.sizeOf(parsedIndex) : undefined;
    if (afterTotal !== beforeTotal || afterSize !== beforeSize) {
      bump((value) => value + 1);
    }
  }, []);

  // Bound once, on mount. The getter is read through `latest`, not as a dependency: a host
  // writes `() => ref.current`, which is a new function every render, and depending on it
  // would tear down and rebuild the virtualizer — and every measurement it holds — once per
  // render. That is the loop this hook had on its first version.
  useEffect(() => {
    const element = latest.current.getScrollElement();
    if (element === null) return undefined;
    const readMargin = latest.current.scrollMargin;
    const virtualizer = createVirtualizer(element, {
      count: () => latest.current.count,
      itemSize: (index: number) => latest.current.estimateSize(index),
      onRange: (next: Range) => setRange(next),
      scheduler: createScheduler(),
      ...(overscan === undefined ? {} : { overscan }),
      ...(lanes === undefined ? {} : { lanes }),
      ...(horizontal === undefined ? {} : { horizontal }),
      // The engine keys measurements by this, so a reorder keeps every height. Without it a
      // row's size would describe whatever index it used to occupy. It goes through
      // `keyReader` rather than the render's own function: an inline `(i) => items[i].id`
      // is a new identity every render, and depending on it would rebuild the engine —
      // and drop every measurement — once per render, which is the loop the comment
      // above the effect exists to prevent.
      getItemKey: (index: number) => {
        const read = keyReader.current;
        return read === undefined ? index : read(index);
      },
      // Passed as a reader even when it is a number, so a margin that changes after layout
      // (the normal case: `offsetTop` before the first paint is zero) is re-read per range
      // rather than frozen at mount.
      ...(readMargin === undefined
        ? {}
        : { scrollMargin: typeof readMargin === "function" ? readMargin : () => readMargin }),
      ...(latest.current.scrollPaddingStart === undefined
        ? {}
        : { scrollPaddingStart: latest.current.scrollPaddingStart }),
      ...(latest.current.scrollPaddingEnd === undefined
        ? {}
        : { scrollPaddingEnd: latest.current.scrollPaddingEnd }),
      ...(latest.current.anchorTo === undefined ? {} : { anchorTo: latest.current.anchorTo }),
      ...(latest.current.followOnAppend === undefined
        ? {}
        : { followOnAppend: latest.current.followOnAppend }),
      ...(latest.current.scrollEndThreshold === undefined
        ? {}
        : { scrollEndThreshold: latest.current.scrollEndThreshold }),
      ...(latest.current.maintainScrollPosition === undefined
        ? {}
        : { maintainScrollPosition: latest.current.maintainScrollPosition }),
    });
    virtualizerRef.current = virtualizer;
    // The first window is the caller's decision, per the engine's contract.
    virtualizer.update();
    return () => {
      virtualizer.destroy();
      virtualizerRef.current = null;
    };
  }, [overscan, lanes, horizontal, marginKey]);

  // A count change is data, and the engine only looks at data when asked: without
  // this the window, the total and the end-anchor bookkeeping all stay at the old
  // count until the next scroll or measurement — which for an append at the bottom
  // of a chat is never, because the new row is not in the window that would measure
  // it. One update per count change is the hook's half of the reference's onChange.
  const itemCount = options.count;
  useEffect(() => {
    virtualizerRef.current?.update();
  }, [itemCount]);

  // Computed every render rather than memoised.
  //
  // What it produces is one screenful — a few dozen items — and each one costs one O(log n)
  // `offsetOf`, so the work is smaller than rendering those items will be. Memoising it needed
  // a dependency list that names every input, and the first version's list was missing two:
  // a `count` that changed without the window changing (one item added below the fold) and a
  // `rangeExtractor` whose identity changed both left `getVirtualItems` answering from the
  // previous render. Recomputing cannot drift; the memo could, and did.
  const indices = resolveIndices(range, latest.current.count, extractor.current);
  const items = placeItems(
    indices,
    range,
    lanes,
    virtualizerRef.current,
    latest.current.estimateSize,
    keyReader.current,
  );

  // The handle is stable across renders, and its methods read through a ref.
  //
  // A host captures this object once — in an event handler, an effect's dependency list, a
  // memoised child — and a fresh object per render would make every one of those captures
  // stale: `getVirtualItems` would answer with the window from the render it was created in.
  // Returning a new object was the shape of the reference's API and the reason its own docs
  // tell you not to put it in a dependency array.
  const handleRef = useRef<ReactVirtualizer | null>(null);
  const live = useRef({ items, range });
  live.current = { items, range };
  if (handleRef.current === null) {
    handleRef.current = {
      getVirtualItems: () => live.current.items,
      // The engine's total, not the range state's: the range only catches up one
      // commit after the data changes, and a spacer sized from it clamps the
      // end-pin scroll that same commit triggers. The engine answers the same
      // question synchronously, so the height is right in the render that needs it.
      getTotalSize: () => virtualizerRef.current?.getTotalSize() ?? live.current.range.total,
      measureElement,
      scrollToIndex: (index, align) => virtualizerRef.current?.scrollToIndex(index, align),
      scrollToOffset: (offset) => virtualizerRef.current?.scrollToOffset(offset),
      offsetOf: (index) => virtualizerRef.current?.offsetOf(index) ?? 0,
      indexAt: (offset) => virtualizerRef.current?.indexAt(offset) ?? 0,
      getDistanceFromEnd: () => virtualizerRef.current?.getDistanceFromEnd() ?? 0,
      isAtEnd: (threshold) => virtualizerRef.current?.isAtEnd(threshold) ?? false,
      scrollToEnd: () => virtualizerRef.current?.scrollToEnd(),
      measure: () => virtualizerRef.current?.update(),
      forget: (key) => {
        virtualizerRef.current?.forget(key);
        bump((value) => value + 1);
      },
    };
  }
  return handleRef.current;
}

/**
 * A virtualised list whose scroller is the document.
 *
 * The same engine, bound to `window` instead of an element. Three facts change and nothing
 * else does:
 *
 * - The scroll offset is `window.scrollY`, not an element's `scrollTop`.
 * - The viewport is the window's height.
 * - Every row's offset must be measured from the *document*, so `scrollMargin` is required
 *   in practice: it is the list's own `offsetTop`, and a host passes
 *   `() => listRef.current?.offsetTop ?? 0`.
 *
 * Rows are positioned inside the list as they are in `useVirtualizer`; the document scroll is
 * what moves them, which is why the host must not also translate the container.
 */
export function useWindowVirtualizer(
  options: Omit<UseVirtualizerOptions, "getScrollElement" | "horizontal">,
): ReactVirtualizer {
  return useVirtualizer({
    ...options,
    getScrollElement: () => (typeof window === "undefined" ? null : windowScroller()),
    horizontal: false,
  });
}

/**
 * The element the window virtualizer binds to.
 *
 * `document.scrollingElement` is the element the platform treats as the page scroller, and it
 * is where `scrollTop` actually lives — `window.scrollY` is a mirror of it. Binding to it means
 * the same engine code path serves both hooks; binding to `document.documentElement` directly
 * works on every browser that has `scrollingElement`, and the fallback covers the ones that
 * do not.
 */
function windowScroller(): HTMLElement | null {
  const scrolling = document.scrollingElement;
  return scrolling instanceof HTMLElement ? scrolling : document.documentElement;
}

/**
 * The indices to render for one frame: the extractor's answer, or the window's.
 *
 * Normalisation lives in the engine, so a host extractor that returns duplicates or an
 * out-of-range index gets the same treatment as `withStickyIndices`.
 */
function resolveIndices(range: Range, count: number, extractor: RangeExtractor | undefined): readonly number[] {
  if (extractor === undefined) {
    const out: number[] = [];
    for (let index = range.start; index < range.end; index += 1) out.push(index);
    return out;
  }
  return normalise(extractor({ range, count }), count);
}

/** In-range integers, ascending, de-duplicated. Mirrors `@bevelo/virtual`'s contract. */
function normalise(indices: readonly number[], count: number): readonly number[] {
  const limit = Math.max(0, Math.floor(count));
  const seen = new Set<number>();
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= limit) continue;
    seen.add(index);
  }
  return [...seen].sort((left, right) => left - right);
}

/**
 * Turns indices into placed items.
 *
 * Row starts come from the engine's `offsetOf`, not from a running total over the window:
 * with `lanes` the window is row-aligned, but an extractor may hand back an index outside it
 * (a pinned header), and a running total would place that index wherever the loop happened to
 * be. Asking for each row's real offset costs O(log n) and is right for both.
 */
function placeItems(
  indices: readonly number[],
  range: Range,
  lanes: number | undefined,
  virtualizer: Virtualizer | null,
  estimate: (index: number) => number,
  getKey: ((index: number) => string | number) | undefined,
): readonly VirtualItem[] {
  const laneCount = lanes === undefined || lanes < 1 ? 1 : Math.floor(lanes);
  const out: VirtualItem[] = [];
  for (const index of indices) {
    const rowStart = laneCount === 1 ? index : index - (index % laneCount);
    const start = virtualizer === null ? range.offset : virtualizer.offsetOf(rowStart);
    const size = virtualizer === null ? fallbackSize(rowStart, laneCount, estimate) : virtualizerRowSize(virtualizer, rowStart, laneCount);
    out.push({
      index,
      start,
      size,
      key: getKey === undefined ? index : getKey(index),
      lane: laneCount === 1 ? 0 : index % laneCount,
    });
  }
  return out;
}

/** The tallest member of a row, which is the row's height. */
function virtualizerRowSize(virtualizer: Virtualizer, rowStart: number, laneCount: number): number {
  let tallest = 0;
  for (let member = rowStart; member < rowStart + laneCount; member += 1) {
    const size = virtualizer.sizeOf(member);
    if (size !== undefined && size > tallest) tallest = size;
  }
  // A row whose members are all unmeasured falls back to the engine's estimate through the
  // index it already holds, so the reported size still matches the geometry.
  return tallest === 0 ? Math.max(0, virtualizer.offsetOf(rowStart + 1) - virtualizer.offsetOf(rowStart)) : tallest;
}

/** Before the engine is bound, the best a row can report is its estimate. */
function fallbackSize(rowStart: number, laneCount: number, estimate: (index: number) => number): number {
  let tallest = 0;
  for (let member = rowStart; member < rowStart + laneCount; member += 1) {
    const size = Math.max(0, estimate(member));
    if (size > tallest) tallest = size;
  }
  return tallest;
}

/**
 * A stable description of the margin for the effect's dependency list.
 *
 * A number is itself; a reader is not part of the dependency, because it is re-read per range
 * and an inline arrow would otherwise rebuild the engine on every render. `"reader"` is the
 * marker that keeps the effect from re-running while still letting a number change rebuild it.
 */
function describeMargin(margin: number | (() => number) | undefined): number | "reader" | undefined {
  if (margin === undefined) return undefined;
  return typeof margin === "function" ? "reader" : margin;
}
