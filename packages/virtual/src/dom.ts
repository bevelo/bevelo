/**
 * @stable
 */
import { DEFAULT_OVERSCAN, computeRange, type Range, type RangeIndex, type RangeInput } from "./range";
import { createSizeIndex } from "./measure";
import type { SizeIndex } from "./measure";
import { clampIndex, isSize, normalizeCount, normalizeLength, sanitizeSize } from "./sizes";

/**
 * Frame driver, structurally identical to `@ui-kit/motion`'s `Scheduler`.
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
  let pendingFrame: number | undefined;
  let lastRange: Range | undefined;
  // End-anchor bookkeeping: what the previous update saw, so this one can tell an
  // append (count grew) from a resize (total grew). "Was the viewport at the end"
  // is deliberately *not* stored — it is recomputed from the live scroll offset
  // against the previous total inside `followEndIfPinned`, so an explicit
  // `scrollToIndex` in the same frame as an append wins over the follow instead of
  // being overridden by a stale pin.
  let lastCount = -1;
  let lastTotal = -1;
  // Measured sizes live here, not in the caller: a host that passes no `measured` reader
  // still gets dynamic heights, which is the whole point of measuring elements.
  const sizes = new Map<string | number, number>();
  // Which key each index currently names, and the reverse, filled by `sizeAt` as the range
  // walks. Rebuilding both per call is what keeps them honest after a reorder, and it is
  // O(visible) rather than O(count): only the window's items are ever asked about.
  const keyAt = (index: number): string | number => {
    const getKey = options.getItemKey;
    return getKey === undefined ? index : getKey(index);
  };
  // One observer per measured element, keyed by the element so a re-render reuses it.
  const observers = new Map<Element, { readonly stop: () => void; key: string | number }>();

  const sizeAt = (index: number): number => {
    const size = measured?.(index);
    if (isSize(size)) return size;
    const observed = sizes.get(keyAt(index));
    if (observed !== undefined) return observed;
    return sanitizeSize(estimate(index));
  };

  // A prefix-sum index over the same items, rebuilt only when the data's shape changes.
  //
  // The scan in computeRange is O(n) per call, and a measurement calls it: a screenful of
  // rows then costs O(n²). Measured on this build, 1,000 rows were 0.057ms each at 1,000 items
  // and 1.033ms each at 20,000 — 18× for identical work. The index makes a measurement
  // O(log n), which is what makes "a list that keeps arriving" affordable.
  //
  // With `lanes` the index is built over *rows*, not items: `offsetOf` is documented as "the
  // pixel offset of this index", and in a three-lane grid item 3 is at the top of row 1, which
  // is the same pixel as item 2's row. An item-indexed Fenwick reports 3 rows' worth of
  // height for item 3 and every lane below the first row lands a row too low.
  const lanesForIndex = normalizeLanesOption(options.lanes);
  let index: SizeIndex | null = null;
  let indexCount = -1;
  /**
   * Whether the index still describes the data.
   *
   * A key reader is O(1) per call but the comparison is not free at 60 frames a second, so
   * the check runs over a small fixed window rather than the whole list: a key that changed
   * inside the rendered window moves the rows around it, and one that changed far below the
   * viewport is caught by the scroll that reaches it. `getItemKey === undefined` is the
   * common case and costs nothing — the count is the whole signature.
   */
  const indexStillFits = (count: number): boolean => {
    if (index === null || indexCount !== count) return false;
    const getKey = options.getItemKey;
    if (getKey === undefined) return true;
    for (let i = 0; i < Math.min(count, 32); i += 1) {
      if (indexKeyAt[i] !== getKey(i)) return false;
    }
    return true;
  };
  const indexKeyAt: (string | number)[] = [];

  const ensureIndex = (count: number): SizeIndex => {
    if (indexStillFits(count)) {
      return index as SizeIndex;
    }
    // Rows, not items, when items share rows: the index answers pixels, and every item in a
    // row sits at the same pixel. See the note above `lanesForIndex`.
    const entries = lanesForIndex === 1 ? count : Math.ceil(count / lanesForIndex);
    const built = createSizeIndex({
      count: entries,
      estimate: (entry) => (lanesForIndex === 1 ? sizeAt(entry) : rowSizeOf(entry, count)),
    });
    index = built;
    indexCount = count;
    const getKey = options.getItemKey;
    if (getKey !== undefined) {
      for (let i = 0; i < Math.min(count, 32); i += 1) {
        indexKeyAt[i] = getKey(i);
      }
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
   * before asking — and for an index that is mid-row, the answer must be the row's *start*,
   * not the offset the row-index would give for the item itself. That is why the two
   * functions both floor: one to name the row, one to place it.
   */
  const rowOfItem = (index: number): number => (lanesForIndex === 1 ? index : Math.floor(index / lanesForIndex));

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
    // The index answers in O(log n), whether or not anything has been measured — an index
    // built entirely from estimates is still the right answer for a list nobody has scrolled
    // yet, and building it once beats scanning 20,000 rows on every frame. A caller-supplied
    // `measured` reader forces the scan, because the index cannot mirror a reader it does not
    // own without copying it on every call.
    const built = ensureIndex(count);
    if (measured !== undefined) {
      return computeRange({
        ...common,
        ...(options.lanes === undefined ? {} : { lanes: options.lanes }),
        measured: (position: number) => measured(position),
      });
    }
    // The index counts rows when items share rows, so the range has to be told which unit
    // its `start`/`end` come back in. Converting here — rather than teaching the range about
    // lanes twice — keeps one place that knows `offsetOf` is a row's offset.
    const adapter: RangeIndex = {
      get count() {
        return built.count;
      },
      get total() {
        return built.total();
      },
      offsetOf: (entry: number) => built.offsetOf(entry),
      indexAt: (offset: number) => built.indexAt(offset),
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

  /**
   * Pixels between the viewport's bottom edge and the end of the list's content.
   *
   * The scrollable maximum is `margin + total - viewport`: the margin is content
   * before the list inside the same scroller, the total is the list's own height,
   * and the viewport is what is visible. Negative means overscroll. The formula
   * assumes the list is the last content in its scroller — trailing siblings are
   * not modelled, the same limitation every element virtualiser has.
   */
  const distanceFromEnd = (): number => {
    const count = normalizeCount(countOf());
    const total = ensureIndex(count).total();
    const margin = readMargin(options.scrollMargin);
    return margin + total - axis.viewport() - axis.scroll();
  };

  /**
   * Scrolls so the list's end meets the viewport's bottom edge.
   *
   * The assignment can land short: the host's geometry — a spacer whose height
   * comes from the range this update is about to report, trailing siblings — may
   * still describe the previous content when the write runs, and the browser
   * clamps to that stale maximum. One frame later the commit has landed, so an
   * instant scroll re-asserts its target — but only while the scroll offset is
   * still exactly where the clamp left it. Any other value means the reader (or
   * a newer pin) moved it, and the stale target is dropped rather than fought.
   */
  const scrollToEndPosition = (smooth: boolean): void => {
    const count = normalizeCount(countOf());
    const total = ensureIndex(count).total();
    const margin = readMargin(options.scrollMargin);
    const target = Math.max(
      0,
      margin + total - axis.viewport() + normalizePadding(options.scrollPaddingEnd),
    );
    axis.setScroll(target, smooth ? "smooth" : undefined);
    if (smooth || destroyed) return;
    const landed = axis.scroll();
    if (landed === target) return;
    scheduler.request(() => {
      if (destroyed || axis.scroll() !== landed) return;
      axis.setScroll(target);
    });
  };

  /**
   * Whether the viewport was at the end as of the *previous* update's content.
   *
   * The live scroll offset is read against `lastTotal`, not the total about to be
   * computed: after an append the scroll has not moved but the total has, so asking
   * "am I at the end of the new content" would always answer no. Asking "was I at
   * the end of the old content" is the question the follow actually needs — and
   * reading the live offset (rather than a flag refreshed by the last update) means
   * a `scrollToIndex` earlier in the same frame already counts as "the reader left".
   */
  const wasAtEndBefore = (): boolean => {
    if (lastCount < 0 || lastTotal < 0) return false;
    const margin = readMargin(options.scrollMargin);
    return margin + lastTotal - axis.viewport() - axis.scroll() <= endThreshold();
  };

  /**
   * Applies the end-anchor rules ahead of a range rebuild.
   *
   * Two independent triggers, matching the reference's split between `anchorTo` and
   * `followOnAppend`:
   *
   * - count grew and `followOnAppend` is set: scroll to the new end, because the
   *   viewport was pinned before the append.
   * - `anchorTo: "end"` and the total grew at the same count — a streaming last row
   *   reporting a taller measurement, a font swap, a `forget` — and the viewport was
   *   pinned: keep it pinned. Instant always; animating a per-frame resize pin
   *   would lag the content it is chasing.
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
      const total = ensureIndex(count).total();
      if (total > lastTotal) {
        scrollToEndPosition(false);
      }
    }
  };

  const endThreshold = (): number => normalizeEndThreshold(options.scrollEndThreshold);

  const update = (): void => {
    if (destroyed) return;
    followEndIfPinned();
    const next = buildRange();
    if (lastRange === undefined || !sameRange(lastRange, next)) {
      lastRange = next;
      options.onRange(next);
    }
    const count = normalizeCount(countOf());
    lastCount = count;
    lastTotal = ensureIndex(count).total();
  };

  // Coalesce: while a frame is queued every further scroll event is dropped,
  // because the frame will read the final scrollTop when it runs. The alternative
  // (a range computation per event) is what makes older virtualisers stutter on
  // momentum scrolling.
  const onScroll = (): void => {
    if (destroyed || pendingFrame !== undefined) return;
    pendingFrame = scheduler.request(() => {
      pendingFrame = undefined;
      update();
    });
  };

  element.addEventListener("scroll", onScroll, { passive: true });

  const observer = observeViewport(element, update);

  /**
   * The scroll offset that puts an item where `align` asks.
   *
   * Split out from the setter so it is testable as arithmetic and so `offsetOf` can answer
   * the same geometry the scroll uses. The padding is applied on the inside of the viewport:
   * `scrollPaddingStart` is the right answer for a row that must clear a sticky header, and
   * clamping to the scrollable maximum is the wrong one — a browser clamps for us, and doing
   * it here would make "scroll the first row below the header" impossible when the list is
   * short enough to fit.
   */
  const offsetForAlign = (target: number, align: VirtualizerAlign): number => {
    const total = ensureIndex(normalizeCount(countOf())).total();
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

  const scrollToIndex = (index: number, align: VirtualizerAlign = "start"): void => {
    if (destroyed) return;
    const count = normalizeCount(countOf());
    if (count === 0) return;
    const target = clampIndex(index, count);
    axis.setScroll(offsetForAlign(target, align) + readMargin(options.scrollMargin));
    // jsdom and a browser that is already at the new offset both fail to fire a
    // scroll event for this assignment; reporting the range here keeps the
    // promise that the consumer hears about every change.
    update();
  };

  /**
   * Scrolls to a pixel offset inside the list.
   *
   * The margin is added back: the option subtracts it from what the scroller reports, so a
   * caller holding one of this virtualizer's own offsets must have it added when the value
   * leaves the virtualizer. Getting this backwards is the classic "scrolls 200px short" bug
   * in a list under a header, which is why the two live next to each other in one function.
   */
  const scrollToOffset = (offset: number): void => {
    if (destroyed) return;
    axis.setScroll(Math.max(0, normalizeLengthish(offset)) + readMargin(options.scrollMargin));
    update();
  };

  /**
   * Pixel offset of one item from the list's start.
   *
   * With lanes this is the item's **row** start: three items share a row's top edge, and
   * reporting "item 3 is two rows lower than it is" is the bug a per-item index has. The
   * pair with {@link indexAtOffset} still round-trips — `indexAt` answers the first item of
   * the row at that offset — which is the contract a scroll indicator needs.
   */
  const offsetOfIndex = (index: number): number => {
    const count = normalizeCount(countOf());
    if (count === 0) return 0;
    return ensureIndex(count).offsetOf(rowOfItem(clampIndex(index, count)));
  };

  /** The first item of the row at a pixel offset from the list's start. */
  const indexAtOffset = (offset: number): number => {
    const count = normalizeCount(countOf());
    if (count === 0) return 0;
    // No margin added here: `offsetOf` answers in list-relative pixels, so its inverse must
    // take the same space or the pair would not round-trip.
    const row = ensureIndex(count).indexAt(normalizeLength(offset));
    if (lanesForIndex === 1) return row;
    return Math.min(clampIndex(row * lanesForIndex, count), count - 1);
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    element.removeEventListener("scroll", onScroll);
    observer?.disconnect();
    // Every row observer this virtualizer installed goes with it; a host that keeps a
    // measured element mounted after the list is torn down must not keep paying for it.
    for (const entry of observers.values()) entry.stop();
    observers.clear();
    sizes.clear();
    if (pendingFrame !== undefined) {
      scheduler.cancel(pendingFrame);
      pendingFrame = undefined;
    }
  };

  /**
   * Observes one element's box, once.
   *
   * A row that re-renders keeps its observer: the map is keyed by the element, and a size
   * that has not changed asks for nothing, so a scroll frame costs one comparison per
   * visible row rather than a new observer per commit.
   */
  const measureElement = (element: Element | null): void => {
    if (destroyed || element === null || !(element instanceof HTMLElement)) return;
    if (observers.has(element)) return;
    // `data-key` wins over `data-index`: a row that was reordered keeps its measurement
    // because the key names the item, not the slot. A host that writes only `data-index`
    // gets index-keyed behaviour, which is what it asked for.
    const rawKey = element.dataset["key"];
    const position = element.dataset["index"] === undefined ? Number.NaN : Number(element.dataset["index"]);
    const key: string | number = rawKey !== undefined ? rawKey : position;
    if (rawKey === undefined && !Number.isFinite(position)) return;
    const write = (size: number): void => {
      if (!isSize(size)) return;
      if (sizes.get(key) === size) return;
      sizes.set(key, size);
      // The index is keyed by position, so a measurement records its owner's current one.
      // A row reports its own index from `data-index`, which the host wrote for the frame it
      // measured; a reorder in between is caught by the signature check on the next range.
      if (index !== null && Number.isFinite(position)) {
        if (lanesForIndex === 1) {
          index.set(position, size);
        } else {
          // The index counts rows, and a measured element is one *item* in one. Writing the
          // item's height against the row would under-report a row whose tallest member is a
          // different lane, so the row's entry is recomputed from every member instead.
          const row = Math.floor(position / lanesForIndex);
          index.set(row, rowSizeOf(row, normalizeCount(countOf())));
        }
      }
      update();
    };
    // The first measurement is synchronous: a row already on screen with its real height
    // should not wait a frame to be counted, or the list jumps once after paint.
    write(element.getBoundingClientRect().height);
    // Read off the global at call time, not the bare identifier: a host (or a test) can
    // install or remove the constructor between calls, and a captured binding would pin
    // whichever one existed when this module was first evaluated.
    const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (Observer === undefined) {
      observers.set(element, { key, stop: () => undefined });
      return;
    }
    const observer = new Observer(() => {
      write(element.getBoundingClientRect().height);
    });
    observer.observe(element);
    observers.set(element, {
      key,
      stop: () => {
        observer.disconnect();
      },
    });
  };

  /**
   * The measured size of one index, or undefined while it is still the estimate.
   *
   * Both identities are tried: a host that writes `data-key` on its rows measures by key,
   * and one that does not measures by index. Asking for an index should answer for whichever
   * of the two that item was measured under, rather than silently reporting "not measured"
   * because the host's markup and its `getItemKey` disagree.
   */
  const sizeOf = (index: number): number | undefined => sizes.get(keyAt(index)) ?? sizes.get(index);

  /**
   * Forgets one item's measurement, for a host that changed an item in place.
   *
   * The index is rebuilt rather than patched: a forgotten item's position is known only
   * through the key, and the index is keyed by position, so finding the slot would be a scan
   * of the same length as the rebuild. A change-in-place is a user action, not a frame.
   */
  const forget = (key: string | number): void => {
    sizes.delete(key);
    index = null;
    indexCount = -1;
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
    getTotalSize: () => ensureIndex(normalizeCount(countOf())).total(),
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
 *
 * One object, so every place that touches the scroller goes through the same pair of
 * property names. The alternative — `options.horizontal ? element.scrollLeft : element.scrollTop`
 * repeated at each call site — is how a horizontal list ends up scrolling on one axis and
 * windowing on the other, which looks like a layout bug and is not.
 */
interface Axis {
  scroll(): number;
  /**
   * `"smooth"` asks the element for an animated scroll where the platform offers
   * one (`Element.scrollTo` with a behavior) and falls back to the instant
   * assignment everywhere else — jsdom, older embedders, or a scrollTo that throws.
   */
  setScroll(value: number, behavior?: "smooth"): void;
  viewport(): number;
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
    };
  }
  return {
    scroll: () => element.scrollTop,
    setScroll: (value, behavior) => {
      if (behavior === "smooth" && smoothScrollTo(value)) return;
      element.scrollTop = value;
    },
    viewport: () => element.clientHeight,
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

/**
 * Observes the element's own box. Without ResizeObserver (jsdom, older embedders)
 * the virtualizer still works; the consumer drives `update()` after its own
 * layout changes. Rejected alternative: a window `resize` listener, which misses
 * every container-driven resize (a sidebar collapsing, a split pane dragging).
 */
function observeViewport(element: HTMLElement, onResize: () => void): ResizeObserver | undefined {
  const Constructor = typeof ResizeObserver === "undefined" ? undefined : ResizeObserver;
  if (Constructor === undefined) return undefined;
  const observer = new Constructor(() => {
    onResize();
  });
  observer.observe(element);
  return observer;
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
