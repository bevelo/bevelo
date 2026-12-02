/**
 * @stable
 */
import { DEFAULT_OVERSCAN, computeRange, type Range, type RangeIndex, type RangeInput } from "./range";
import { createSizeIndex } from "./measure";
import type { SizeIndex } from "./measure";
import { clampIndex, isSize, normalizeCount, normalizeLength, sanitizeSize } from "./sizes";
import { observeViewport } from "./viewport";

/**
 * Frame driver, structurally identical to `@bevelo/motion`'s `Scheduler`.
 *
 * It is declared here rather than imported because packages in this workspace
 * have no runtime dependencies and no deep imports; the shapes are compatible,
 * so a motion scheduler can be passed as-is. The DOM layer only needs a way to
 * defer work to the next frame, and injection is what makes the scroll path
 * testable without waiting for one.
 */
export interface Scheduler {
  /** Monotonic time in milliseconds; the DOM layer does not use it itself, but the contract exposes it. */
  now(): number;
  /** Requests one callback on the next frame; returns a handle for {@link Scheduler.cancel}. */
  request(callback: (now: number) => void): number;
  /** Cancels a pending request. */
  cancel(handle: number): void;
}

/** Where an item should sit in the viewport after {@link Virtualizer.scrollToIndex}. */
export type VirtualizerAlign = "start" | "center" | "end";

/**
 * How {@link VirtualizerOptions.followOnAppend} scrolls when it follows.
 *
 * `true` and `"auto"`/`"instant"` all land instantly — the assignment form has no
 * animation to configure — and `"smooth"` asks the element for an animated scroll
 * where the platform offers one.
 */
export type VirtualizerFollowOnAppend = boolean | "auto" | "smooth" | "instant";

/** Everything {@link createVirtualizer} needs. */
export interface VirtualizerOptions {
  /**
   * Which axis the list scrolls along. Defaults to `false`: a vertical list.
   *
   * A horizontal list is the same window maths reading `scrollLeft` and `clientWidth` instead
   * of `scrollTop` and `clientHeight`. The reference makes this a flag too; the alternative —
   * a second set of "column" functions — is the duplication that lets one axis drift from the
   * other, which is why `columnWindow` already delegates to `computeRange`.
   */
  readonly horizontal?: boolean;
  /**
   * Number of items, or a reader for it when the data changes under the same
   * virtualizer. Required — the range math cannot run without it, and the DOM
   * layer has no other source for it.
   */
  readonly count: number | (() => number);
  /** Fixed item height in pixels, or an estimate per index when heights are unknown. */
  readonly itemSize: number | ((index: number) => number);
  /** Extra items rendered on each side; defaults to {@link DEFAULT_OVERSCAN}. */
  readonly overscan?: number;
  /** Measured size per index; takes precedence over `itemSize`. */
  readonly measured?: (index: number) => number | undefined;
  /** How many items share a row. Defaults to 1, which is a plain list. */
  readonly lanes?: number;
  /**
   * The stable identity of the item at `index`.
   *
   * Measurements are keyed by this, not by index: inserting a row above shifts every index
   * below it, and a size stored against index 4 would then describe whatever moved into
   * slot 4. With a key, a measurement follows its item through an insert, a delete, a sort
   * and a filter, which is the difference between "heights are right after the first paint"
   * and "heights are right from then on".
   *
   * Omitted, the identity is the index, which is correct only for a list that never
   * reorders — the same caveat the reference has, stated instead of assumed.
   *
   * A host that writes `data-key` on its measured rows must also pass this: the element
   * records its size under the key it carries, and `sizeOf(index)` can only answer if it can
   * name the key that index stands for. The two are one contract — markup and reader — and a
   * host that supplies one without the other gets measurements it cannot query.
   */
  readonly getItemKey?: (index: number) => string | number;
  /**
   * Pixels of content before this list inside the same scroller, for a list that lives in a
   * document or under a sticky header. See {@link RangeInput.scrollMargin}.
   *
   * A number is the static case. A reader is for a margin that moves — a collapsible header
   * above the list, a toolbar that wraps — and it is read once per range, not per frame.
   */
  readonly scrollMargin?: number | (() => number);
  /**
   * Pixels of the viewport that are covered by sticky chrome at the top (or left): a pinned
   * table header, a floating toolbar. `scrollToIndex` treats the visible band as starting
   * after it, so an aligned row lands below the chrome instead of behind it.
   *
   * It does not change the window: a row under a translucent toolbar is still visible, and
   * shrinking the window would unmount rows that are painted. The two are different
   * questions and this option only answers the second.
   */
  readonly scrollPaddingStart?: number;
  /** The equivalent at the far edge, for `align: "end"` and the scrollable maximum. */
  readonly scrollPaddingEnd?: number;
  /**
   * Which edge of the content the viewport treats as its anchor as the data changes.
   *
   * `"start"` (the default) is the plain list contract: nothing is pinned, the window
   * follows the scroll offset. `"end"` is the chat/log contract: while the viewport is
   * within {@link VirtualizerOptions.scrollEndThreshold} of the end, growth of the
   * content's total size — a streaming last row reporting a taller measurement, say —
   * keeps the end pinned instead of leaving the new pixels below the fold.
   *
   * This is the scroll-pinning half of the reference's `anchorTo`. Its other half —
   * keeping the visible item stable across a prepend by key — stays host-driven here:
   * `anchorFor` and `reconcileAnchor` are the primitives for it, and this module
   * deliberately does not diff keys across a count change.
   */
  readonly anchorTo?: "start" | "end";
  /**
   * Whether appending items scrolls a pinned-to-end viewport along to the new end.
   *
   * `true` and `"auto"` scroll instantly, `"instant"` is the same thing spelled out,
   * `"smooth"` asks the element for a smooth scroll where the platform offers one and
   * falls back to instant where it does not. `false` (the default) never follows: an
   * append leaves the scroll offset alone even at the end.
   *
   * The follow fires only when the viewport was already within
   * {@link VirtualizerOptions.scrollEndThreshold} of the end *before* the append — a
   * reader scrolled up through history is not pulled back down. It fires on count
   * growth only; a trim-from-the-front update that keeps the count is not followed
   * (the reference covers that case with retained-key diffing, which this module does
   * not do — see {@link VirtualizerOptions.anchorTo}).
   */
  readonly followOnAppend?: VirtualizerFollowOnAppend;
  /**
   * Pixel distance from the end that still counts as "at the end", for
   * {@link Virtualizer.isAtEnd}, {@link Virtualizer.getDistanceFromEnd}-relative pinning
   * and {@link VirtualizerOptions.followOnAppend}. Defaults to 1, matching the
   * reference; a chat UI that wants "within a row of the bottom counts" passes the row
   * height here.
   */
  readonly scrollEndThreshold?: number;
  /**
   * When true, size changes for measured items strictly above the visible viewport
   * adjust scroll offset by the pixel delta to prevent visible content jumps.
   * Defaults to false.
   */
  readonly maintainScrollPosition?: boolean;
  /** Called with a new range only when it differs from the previous one. */
  readonly onRange: (range: Range) => void;
  /** Injected frame driver for scroll batching. */
  readonly scheduler: Scheduler;
}

/** The imperative handle the consumer keeps. */
export interface Virtualizer {
  /** Scrolls so `index` is at the start, centre or end of the viewport. */
  scrollToIndex(index: number, align?: VirtualizerAlign): void;
  /**
   * Scrolls to a pixel offset inside the list: the sum of the margin, so a host that holds
   * the offset of a row can move to it without converting indices.
   *
   * The offset is list-relative, which is the same space `offsetOf` answers in — the two
   * round-trip, and neither includes {@link VirtualizerOptions.scrollMargin}.
   */
  scrollToOffset(offset: number): void;
  /** Recomputes and, when the range changed, reports it. Call once when data is ready. */
  update(): void;
  /** Removes listeners, disconnects the observer and cancels a pending frame. Terminal. */
  destroy(): void;
  /**
   * Reports one rendered row's real size, keyed by the index in its `data-index`.
   *
   * The seam for dynamic heights: an element carrying `data-index` is measured when it
   * appears and whenever it resizes, and the index it names is what the next range uses.
   * A host that writes this into a ref gets `measureElement` from the reference's API —
   * the same call site, the same attribute — without the reference's per-element observer
   * bookkeeping.
   */
  measureElement(element: Element | null): void;
  /** The measured size of one index, or undefined while it is still the estimate. */
  sizeOf(index: number): number | undefined;
  /**
   * The pixel offset of one index from the list's start, in O(log n) once an index exists.
   *
   * The seam for anything that positions by pixel rather than by index: a scroll indicator, a
   * minimap, a sticky header that has to know which row it is covering, a drop target that
   * computes which row the pointer is over. Without it a host scans the list itself, which is
   * the O(n) cost the prefix-sum index exists to avoid.
   */
  offsetOf(index: number): number;
  /** The index at a pixel offset from the list's start; the inverse of {@link offsetOf}. */
  indexAt(offset: number): number;
  /** Total pixel size of the list, excluding the margin. O(1). */
  getTotalSize(): number;
  /**
   * Pixels between the viewport's bottom edge and the end of the list's content.
   *
   * Zero or negative means the end is visible (negative is overscroll, which browsers
   * produce on rubber-banding). The measurement assumes the list is the last content
   * inside its scroller — trailing siblings below it are not modelled, the same
   * limitation every element virtualiser has.
   */
  getDistanceFromEnd(): number;
  /**
   * Whether the viewport is within `threshold` pixels of the end.
   *
   * `threshold` defaults to {@link VirtualizerOptions.scrollEndThreshold} (itself
   * defaulting to 1). This is the same predicate {@link VirtualizerOptions.anchorTo}
   * and {@link VirtualizerOptions.followOnAppend} consult, exposed so a host can draw
   * its own "jump to latest" affordance on the same rule.
   */
  isAtEnd(threshold?: number): boolean;
  /** Scrolls so the end of the list sits at the bottom of the viewport. */
  scrollToEnd(): void;
  /**
   * Forgets one item's measured size.
   *
   * The seam for an item whose content changed without its element being replaced — an
   * expanded row, an edited cell. The next frame falls back to the estimate, and the resize
   * observer writes the real height again on the frame after.
   */
  forget(key: string | number): void;
}

/**
 * Binds the pure range math to a scroller element.
 *
 * The constructor deliberately does not emit an initial range: its consumer has
 * not rendered the window the callback is about to describe, and a callback
 * fired from a constructor cannot be cancelled by the caller. The first frame is
 * the caller's decision, made with {@link Virtualizer.update} once its data
 * exists.
 *
 * Scroll notifications are coalesced through the scheduler, so a burst of scroll
 * events in one frame produces one range computation and at most one callback.
 * Resize notifications are not batched: layout changed, and waiting a frame
 * would paint blank rows after an orientation change.
 */
export function createVirtualizer(element: HTMLElement, options: VirtualizerOptions): Virtualizer {
  const scheduler = options.scheduler;
  const overscan = options.overscan ?? DEFAULT_OVERSCAN;
  const estimate =
    typeof options.itemSize === "function" ? options.itemSize : constantSize(options.itemSize);
  const countOf = typeof options.count === "function" ? options.count : constantCount(options.count);
  const measured = options.measured;
  const axis = createAxis(element, options.horizontal === true);

  let destroyed = false;
  let lastRange: Range | undefined;
  let pendingEndFrame: number | undefined;
  // End-anchor bookkeeping: what the previous update saw, so this one can tell an
  // append (count grew) from a resize (total grew). "Was the viewport at the end"
  // is deliberately not stored: it is recomputed from the live scroll offset
  // against the previous total inside `followEndIfPinned`, so an explicit
  // `scrollToIndex` in the same frame as an append wins over the follow instead of
  // being overridden by a stale pin.
  let lastCount = -1;
  let lastTotal = -1;
  // Measured sizes live here, not in the caller: a host that passes no `measured` reader
  // still gets dynamic heights, which is the whole point of measuring elements.
  const sizes = new Map<string | number, number>();
  const keyToPosition = new Map<string | number, number>();
  // Which key each index currently names, and the reverse, filled by `sizeAt` as the range
  // walks. Rebuilding both per call is what keeps them honest after a reorder, and it is
  // O(visible) rather than O(count): only the window's items are ever asked about.
  const keyAt = (index: number): string | number => {
    const getKey = options.getItemKey;
    return getKey === undefined ? index : getKey(index);
  };
  // Single shared ResizeObserver for all measured rows, keyed by element so a re-render
  // or recycled DOM node reuses or rebinds without leaking observers.
  interface ObservedEntry {
    key: string | number;
    position: number;
    wasConnected: boolean;
  }
  const observed = new Map<Element, ObservedEntry>();
  let sharedObserver: ResizeObserver | null = null;

  const sizeAt = (index: number): number => {
    const size = measured?.(index);
    if (isSize(size)) return size;
    const observedSize = sizes.get(keyAt(index));
    if (observedSize !== undefined) return observedSize;
    return sanitizeSize(estimate(index));
  };

  // A prefix-sum index over the same items, rebuilt only when the data's shape changes.
  //
  // The scan in computeRange is O(n) per call, and a measurement calls it: a screenful of
  // rows then costs O(n^2). Measured on this build, 1,000 rows were 0.057ms each at 1,000 items
  // and 1.033ms each at 20,000: 18x for identical work. The index makes a measurement
  // O(log n), which is what makes "a list that keeps arriving" affordable.
  //
  // With `lanes` the index is built over rows, not items: `offsetOf` is documented as "the
  // pixel offset of this index", and in a three-lane grid item 3 is at the top of row 1, which
  // is the same pixel as item 2's row. An item-indexed Fenwick reports 3 rows' worth of
  // height for item 3 and every lane below the first row lands a row too low.
  const lanesForIndex = normalizeLanesOption(options.lanes);
  let index: SizeIndex | null = null;
  let indexCount = -1;
  const headKeys: (string | number)[] = [];
  let windowKeyStart = 0;
  const windowKeys: (string | number)[] = [];

  const syncWindowKeys = (count: number, range: Range | undefined): void => {
    const getKey = options.getItemKey;
    if (getKey === undefined || count === 0) {
      windowKeyStart = 0;
      windowKeys.length = 0;
      return;
    }
    const start = range === undefined ? 0 : Math.min(Math.max(0, range.start - 4), count);
    const end =
      range === undefined
        ? Math.min(count, 64)
        : Math.min(count, Math.max(start, Math.min(range.end + 8, start + 64)));
    windowKeyStart = start;
    windowKeys.length = end - start;
    for (let i = start; i < end; i += 1) {
      windowKeys[i - start] = getKey(i);
    }
  };

  /**
   * Whether the index still describes the data.
   *
   * Checks both the leading slice and the active window keys so reorders anywhere
   * in a large list invalidate the position-indexed Fenwick tree instead of leaving
   * stale offsets past index 32.
   */
  const indexStillFits = (count: number): boolean => {
    if (index === null || indexCount !== count) return false;
    const getKey = options.getItemKey;
    if (getKey === undefined) return true;
    for (let i = 0; i < headKeys.length && i < count; i += 1) {
      if (headKeys[i] !== getKey(i)) return false;
    }
    for (let offset = 0; offset < windowKeys.length && windowKeyStart + offset < count; offset += 1) {
      if (windowKeys[offset] !== getKey(windowKeyStart + offset)) return false;
    }
    return true;
  };

  const ensureIndex = (count: number): SizeIndex => {
    if (indexStillFits(count)) {
      return index as SizeIndex;
    }
    // Rows, not items, when items share rows: the index answers pixels, and every item in a
    // row sits at the same pixel.
    const entries = lanesForIndex === 1 ? count : Math.ceil(count / lanesForIndex);
    const built = createSizeIndex({
      count: entries,
      estimate: (entry) => (lanesForIndex === 1 ? sizeAt(entry) : rowSizeOf(entry, count)),
    });
    index = built;
    indexCount = count;
    const getKey = options.getItemKey;
    headKeys.length = 0;
    if (getKey !== undefined) {
      const headLimit = Math.min(count, 16);
      for (let i = 0; i < headLimit; i += 1) {
        headKeys.push(getKey(i));
      }
      syncWindowKeys(count, lastRange);
    } else {
      windowKeyStart = 0;
      windowKeys.length = 0;
    }
    return built;
  };

  /** The tallest item in one row: the row's own height. */
  const rowSizeOf = (row: number, count: number): number => {
    const from = row * lanesForIndex;
    const to = Math.min(count, from + lanesForIndex);
    let tallest = 0;
    for (let member = from; member < to; member += 1) {
      const size = sizeAt(member);
      if (size > tallest) tallest = size;
    }
    return tallest;
  };

  /**
   * The row index a pixel offset falls in, and that row's top edge.
   *
   * `indexAt` answers a row, so `offsetOfItem` has to translate an item index into its row
   * before asking, and for an index that is mid-row, the answer must be the row's start,
   * not the offset the row-index would give for the item itself. That is why the two
   * functions both floor: one to name the row, one to place it.
   */
  const rowOfItem = (itemIndex: number): number =>
    lanesForIndex === 1 ? itemIndex : Math.floor(itemIndex / lanesForIndex);

  const buildRange = (): Range => {
    const count = normalizeCount(countOf());
    const margin = readMargin(options.scrollMargin);
    const common = {
      count,
      scroll: axis.scroll(),
      viewport: axis.viewport(),
      overscan,
      estimate,
      ...(margin === 0 ? {} : { scrollMargin: margin }),
    };
    if (measured !== undefined) {
      return computeRange({
        ...common,
        ...(options.lanes === undefined ? {} : { lanes: options.lanes }),
        measured: (position: number) => measured(position),
      });
    }
    const built = ensureIndex(count);
    // The index counts rows when items share rows, so the range has to be told which unit
    // its `start`/`end` come back in. Converting here keeps one place that knows `offsetOf`
    // is a row's offset.
    const adapter: RangeIndex = {
      get count() {
        return built.count;
      },
      get total() {
        return built.total();
      },
      offsetOf: (entry: number) => built.offsetOf(entry),
      indexAt: (offset: number) => built.indexAt(offset),
      lowerBound: (offset: number) => built.lowerBound(offset),
    };
    const rowRange = computeRange({ ...common, index: adapter });
    if (lanesForIndex === 1) return rowRange;
    return {
      start: rowRange.start * lanesForIndex,
      end: Math.min(count, rowRange.end * lanesForIndex),
      offset: rowRange.offset,
      size: rowRange.size,
      total: rowRange.total,
    };
  };

  const currentTotal = (count: number): number => {
    if (measured !== undefined) {
      if (lastRange !== undefined && lastCount === count) return lastRange.total;
      return buildRange().total;
    }
    return ensureIndex(count).total();
  };

  /**
   * Pixels between the viewport's bottom edge and the end of the list's content.
   *
   * The scrollable maximum is `margin + total - viewport`: the margin is content
   * before the list inside the same scroller, the total is the list's own height,
   * and the viewport is what is visible. Negative means overscroll.
   */
  const distanceFromEnd = (): number => {
    const count = normalizeCount(countOf());
    const total = currentTotal(count);
    const margin = readMargin(options.scrollMargin);
    return margin + total - axis.viewport() - axis.scroll();
  };

  /**
   * Scrolls so the list's end meets the viewport's bottom edge.
   *
   * The assignment can land short: the host's geometry may still describe the previous
   * content when the write runs, and the browser clamps to that stale maximum. One frame
   * later the commit has landed, so an instant scroll re-asserts its target only while the
   * scroll offset is still exactly where the clamp left it.
   */
  const scrollToEndPosition = (smooth: boolean): void => {
    const count = normalizeCount(countOf());
    const total = currentTotal(count);
    const margin = readMargin(options.scrollMargin);
    const target = Math.max(
      0,
      margin + total - axis.viewport() + normalizePadding(options.scrollPaddingEnd),
    );
    axis.setScroll(target, smooth ? "smooth" : undefined);
    if (smooth || destroyed) return;
    const landed = axis.scroll();
    if (landed === target) return;
    if (pendingEndFrame !== undefined) {
      scheduler.cancel(pendingEndFrame);
      pendingEndFrame = undefined;
    }
    pendingEndFrame = scheduler.request(() => {
      pendingEndFrame = undefined;
      if (destroyed || axis.scroll() !== landed) return;
      axis.setScroll(target);
    });
  };

  /**
   * Whether the viewport was at the end as of the previous update's content.
   */
  const wasAtEndBefore = (): boolean => {
    if (lastCount < 0 || lastTotal < 0) return false;
    const margin = readMargin(options.scrollMargin);
    return margin + lastTotal - axis.viewport() - axis.scroll() <= endThreshold();
  };

  /**
   * Applies the end-anchor rules ahead of a range rebuild.
   */
  const followEndIfPinned = (): void => {
    if (!wasAtEndBefore()) return;
    const count = normalizeCount(countOf());
    const follow = options.followOnAppend;
    if (count > lastCount && follow !== undefined && follow !== false) {
      scrollToEndPosition(follow === "smooth");
      return;
    }
    if (options.anchorTo === "end" && count === lastCount) {
      const total = currentTotal(count);
      if (total > lastTotal) {
        scrollToEndPosition(false);
      }
    }
  };

  const endThreshold = (): number => normalizeEndThreshold(options.scrollEndThreshold);

  const pruneDisconnectedObserved = (): void => {
    if (observed.size === 0) return;
    for (const [el, meta] of observed) {
      if (el.isConnected) {
        meta.wasConnected = true;
      } else if (meta.wasConnected) {
        sharedObserver?.unobserve?.(el);
        observed.delete(el);
      }
    }
  };

  const update = (): void => {
    if (destroyed) return;
    pruneDisconnectedObserved();
    followEndIfPinned();
    const next = buildRange();
    const count = normalizeCount(countOf());
    lastCount = count;
    lastTotal = next.total;
    if (index !== null && indexCount === count && options.getItemKey !== undefined) {
      syncWindowKeys(count, next);
    }
    if (lastRange === undefined || !sameRange(lastRange, next)) {
      lastRange = next;
      options.onRange(next);
    }
  };

  const stopObserving = observeViewport(element, {
    scheduler,
    onViewport: () => update(),
  });

  /**
   * The scroll offset that puts an item where `align` asks.
   */
  const offsetForAlign = (target: number, align: VirtualizerAlign): number => {
    const total = currentTotal(normalizeCount(countOf()));
    const viewport = axis.viewport();
    const start = normalizePadding(options.scrollPaddingStart);
    const end = normalizePadding(options.scrollPaddingEnd);
    const offset = offsetOfIndex(target);
    const size = sizeAt(target);
    let position: number;
    switch (align) {
      case "center":
        position = offset - (viewport - start - end - size) / 2 - start;
        break;
      case "end":
        position = offset + size - viewport + end;
        break;
      default:
        position = offset - start;
        break;
    }
    const maxScroll = Math.max(0, total - viewport);
    return Math.min(Math.max(0, position), maxScroll);
  };

  const scrollToIndex = (targetIndex: number, align: VirtualizerAlign = "start"): void => {
    if (destroyed) return;
    const count = normalizeCount(countOf());
    if (count === 0) return;
    const target = clampIndex(targetIndex, count);
    axis.setScroll(offsetForAlign(target, align) + readMargin(options.scrollMargin));
    // jsdom and a browser that is already at the new offset both fail to fire a
    // scroll event for this assignment; reporting the range here keeps the
    // promise that the consumer hears about every change.
    update();
  };

  const scrollToOffset = (offset: number): void => {
    if (destroyed) return;
    axis.setScroll(Math.max(0, normalizeLengthish(offset)) + readMargin(options.scrollMargin));
    update();
  };

  const offsetOfIndex = (targetIndex: number): number => {
    const count = normalizeCount(countOf());
    if (count === 0) return 0;
    return ensureIndex(count).offsetOf(rowOfItem(clampIndex(targetIndex, count)));
  };

  const indexAtOffset = (offset: number): number => {
    const count = normalizeCount(countOf());
    if (count === 0) return 0;
    const row = ensureIndex(count).indexAt(normalizeLength(offset));
    if (lanesForIndex === 1) return row;
    return Math.min(clampIndex(row * lanesForIndex, count), count - 1);
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    stopObserving();
    if (pendingEndFrame !== undefined) {
      scheduler.cancel(pendingEndFrame);
      pendingEndFrame = undefined;
    }
    sharedObserver?.disconnect();
    sharedObserver = null;
    observed.clear();
    keyToPosition.clear();
    sizes.clear();
  };

  const readIdentity = (el: HTMLElement): { key: string | number; position: number } | undefined => {
    const rawKey = el.dataset["key"];
    const position = el.dataset["index"] === undefined ? Number.NaN : Number(el.dataset["index"]);
    const key: string | number = rawKey !== undefined ? rawKey : position;
    if (rawKey === undefined && !Number.isFinite(position)) return undefined;
    return { key, position };
  };

  const recordMeasurement = (
    key: string | number,
    position: number,
    size: number,
  ): { readonly changed: boolean; readonly scrollDelta: number } => {
    if (!isSize(size)) return { changed: false, scrollDelta: 0 };
    const previousMeasured = sizes.get(key);
    if (previousMeasured === size) return { changed: false, scrollDelta: 0 };

    const count = normalizeCount(countOf());
    const hasPos = Number.isFinite(position) && position >= 0 && position < count;
    const maintain = options.maintainScrollPosition === true;
    const margin = maintain ? readMargin(options.scrollMargin) : 0;
    const currentScroll = maintain ? axis.scroll() : 0;
    const trackAnchor = maintain && hasPos && currentScroll > margin;

    let scrollDelta = 0;
    if (lanesForIndex === 1) {
      const previousEffective =
        previousMeasured ?? (hasPos ? sanitizeSize(estimate(position)) : size);
      if (trackAnchor) {
        const activeIndex = index ?? ensureIndex(count);
        const itemEnd = activeIndex.offsetOf(position) + previousEffective;
        if (itemEnd <= currentScroll - margin) {
          scrollDelta = size - previousEffective;
        }
      }
      sizes.set(key, size);
      if (hasPos) {
        keyToPosition.set(key, position);
        if (indexStillFits(count) && index !== null) {
          index.set(position, size);
        } else if (index !== null) {
          index = null;
          indexCount = -1;
        }
      }
      return { changed: true, scrollDelta };
    }

    const row = hasPos ? Math.floor(position / lanesForIndex) : -1;
    const previousRowSize = hasPos && trackAnchor ? rowSizeOf(row, count) : 0;
    sizes.set(key, size);
    if (hasPos) {
      keyToPosition.set(key, position);
      const nextRowSize = rowSizeOf(row, count);
      if (trackAnchor) {
        const activeIndex = index ?? ensureIndex(count);
        const rowEnd = activeIndex.offsetOf(row) + previousRowSize;
        if (rowEnd <= currentScroll - margin) {
          scrollDelta = nextRowSize - previousRowSize;
        }
      }
      if (indexStillFits(count) && index !== null) {
        index.set(row, nextRowSize);
      } else if (index !== null) {
        index = null;
        indexCount = -1;
      }
    }
    return { changed: true, scrollDelta };
  };

  const applyAnchorScroll = (scrollDelta: number): void => {
    if (scrollDelta === 0 || options.maintainScrollPosition !== true) return;
    axis.setScroll(Math.max(0, axis.scroll() + scrollDelta));
  };

  const ensureObserver = (): ResizeObserver | null => {
    if (sharedObserver !== null) return sharedObserver;
    const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (Observer === undefined) return null;
    sharedObserver = new Observer((entries?: readonly ResizeObserverEntry[]) => {
      if (destroyed) return;
      const targets =
        Array.isArray(entries) && entries.length > 0
          ? entries.map((entry) => entry.target)
          : [...observed.keys()];
      let anyChanged = false;
      let totalScrollDelta = 0;
      for (const target of targets) {
        const meta = observed.get(target);
        if (meta === undefined) continue;
        if (target.isConnected) {
          meta.wasConnected = true;
        } else if (meta.wasConnected) {
          sharedObserver?.unobserve?.(target);
          observed.delete(target);
          continue;
        }
        if (!(target instanceof HTMLElement)) continue;
        const freshId = readIdentity(target);
        if (freshId !== undefined) {
          meta.key = freshId.key;
          meta.position = freshId.position;
        }
        const recorded = recordMeasurement(meta.key, meta.position, axis.measure(target));
        if (recorded.changed) {
          anyChanged = true;
          totalScrollDelta += recorded.scrollDelta;
        }
      }
      applyAnchorScroll(totalScrollDelta);
      if (anyChanged) update();
    });
    return sharedObserver;
  };

  /**
   * Observes one element's box, once, through a single shared ResizeObserver.
   *
   * Re-measures if the DOM node was recycled for another key or index, and skips redundant
   * work when re-called for the exact same mounted element and identity.
   */
  const measureElement = (el: Element | null): void => {
    if (destroyed || el === null || !(el instanceof HTMLElement)) return;
    const identity = readIdentity(el);
    if (identity === undefined) return;
    const existing = observed.get(el);
    if (
      existing !== undefined &&
      existing.key === identity.key &&
      existing.position === identity.position
    ) {
      return;
    }
    if (existing !== undefined) {
      existing.key = identity.key;
      existing.position = identity.position;
      if (el.isConnected) existing.wasConnected = true;
    } else {
      observed.set(el, {
        key: identity.key,
        position: identity.position,
        wasConnected: el.isConnected,
      });
      ensureObserver()?.observe(el);
    }
    const recorded = recordMeasurement(identity.key, identity.position, axis.measure(el));
    if (recorded.changed) {
      applyAnchorScroll(recorded.scrollDelta);
      update();
    }
  };

  const sizeOf = (targetIndex: number): number | undefined =>
    sizes.get(keyAt(targetIndex)) ?? sizes.get(targetIndex);

  /**
   * Forgets one item's measurement, resetting the prefix-sum slot in O(log n) when possible.
   */
  const forget = (key: string | number): void => {
    sizes.delete(key);
    const pos = keyToPosition.get(key);
    keyToPosition.delete(key);
    if (
      index !== null &&
      pos !== undefined &&
      pos >= 0 &&
      pos < indexCount &&
      indexStillFits(indexCount)
    ) {
      if (lanesForIndex === 1) {
        index.reset(pos);
      } else {
        const row = Math.floor(pos / lanesForIndex);
        index.set(row, rowSizeOf(row, indexCount));
      }
    } else {
      index = null;
      indexCount = -1;
    }
    update();
  };

  return {
    scrollToIndex,
    scrollToOffset,
    update,
    destroy,
    measureElement,
    sizeOf,
    offsetOf: offsetOfIndex,
    indexAt: indexAtOffset,
    getTotalSize: () => currentTotal(normalizeCount(countOf())),
    getDistanceFromEnd: distanceFromEnd,
    isAtEnd: (threshold?: number) =>
      distanceFromEnd() <= normalizeEndThreshold(threshold ?? options.scrollEndThreshold),
    scrollToEnd: () => {
      if (destroyed) return;
      scrollToEndPosition(false);
      update();
    },
    forget,
  };
}

/**
 * The axis a virtualizer reads and writes.
 */
interface Axis {
  scroll(): number;
  setScroll(value: number, behavior?: "smooth"): void;
  viewport(): number;
  measure(element: Element): number;
}

function createAxis(element: HTMLElement, horizontal: boolean): Axis {
  const smoothScrollTo = (value: number): boolean => {
    try {
      if (horizontal) {
        element.scrollTo({ left: value, behavior: "smooth" });
      } else {
        element.scrollTo({ top: value, behavior: "smooth" });
      }
      return true;
    } catch {
      return false;
    }
  };
  if (horizontal) {
    return {
      scroll: () => element.scrollLeft,
      setScroll: (value, behavior) => {
        if (behavior === "smooth" && smoothScrollTo(value)) return;
        element.scrollLeft = value;
      },
      viewport: () => element.clientWidth,
      measure: (target) => target.getBoundingClientRect().width,
    };
  }
  return {
    scroll: () => element.scrollTop,
    setScroll: (value, behavior) => {
      if (behavior === "smooth" && smoothScrollTo(value)) return;
      element.scrollTop = value;
    },
    viewport: () => element.clientHeight,
    measure: (target) => target.getBoundingClientRect().height,
  };
}

/** A margin is a number or a reader; a reader is called once per range, not per frame copy. */
function readMargin(margin: number | (() => number) | undefined): number {
  if (margin === undefined) return 0;
  return normalizePadding(typeof margin === "function" ? margin() : margin);
}

/** Padding is a finite, non-negative pixel count; anything else is no padding. */
function normalizePadding(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/** A pixel offset: non-finite becomes zero, negative becomes zero, Infinity is kept. */
function normalizeLengthish(value: number): number {
  if (Number.isNaN(value) || value < 0) return 0;
  return value;
}

/** The lane count an options bag asks for, normalised the way the range does. */
function normalizeLanesOption(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) return 1;
  return Math.max(1, Math.floor(value));
}

/** A non-negative finite pixel threshold; anything else means the 1px default. */
function normalizeEndThreshold(value: number | undefined): number {
  if (value !== undefined && Number.isFinite(value) && value >= 0) return value;
  return 1;
}

function constantSize(size: number): (index: number) => number {
  const safe = sanitizeSize(size);
  return () => safe;
}

function constantCount(count: number): () => number {
  return () => count;
}

function sameRange(previous: Range, next: Range): boolean {
  // Exact comparison is intentional: both values come from the same computation
  // over the same inputs, so an epsilon would only hide a real layout change (a
  // sub-pixel measurement moving the window) while adding flicker on equal ones.
  return (
    previous.start === next.start &&
    previous.end === next.end &&
    previous.offset === next.offset &&
    previous.size === next.size &&
    previous.total === next.total
  );
}
