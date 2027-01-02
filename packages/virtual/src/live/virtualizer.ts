// The live virtualizer: one list along one axis of a runtime Scroller. Sizes are kept
// per key, the Fenwick index over rows is derived from them, and every scroll the
// engine makes is a delta applied to the offset the read pass saw, so a scroll the
// user made in between is never undone.
//
// @experimental — may change in any minor release.

import { frameLoopOf, type FrameLoop } from "@bevelo/runtime";
import { listen } from "@bevelo/runtime/events";
import type { Axis, ItemTrack, Point, Size } from "@bevelo/runtime/geometry";
import { isScrolling, observeSize, onScroll, scrollerOf, type Scroller, type TrackSource } from "@bevelo/runtime/scroll";
import { createStore, type ReadableStore } from "@bevelo/runtime/store";
import { alignedOffset, trackOf, type VirtualizerAlign } from "../pure/anchor";
import { normalizeIndices, type RangeExtractor } from "../pure/extract";
import { createSizeIndex, createUniformSizeIndex, type SizeIndexWriter } from "../pure/measure";
import type { Range } from "../pure/range";
import { clampIndex, isSize, normalizeCount, sanitizeSize } from "../pure/sizes";

/** What a virtualizer windows and how. Passed whole to `createVirtualizer` and to every `update`. */
export interface VirtualizerOptions {
  /** Element, window, or a getter resolved lazily (refs). null: not mounted (SSR uses initialRect). */
  readonly scroller: Element | Window | null | (() => Element | Window | null);
  /** The list element when the scroller is an ancestor or the window; scrollMargin is then measured. */
  readonly element?: Element | null | (() => Element | null);
  /** The scroll axis; default "y". */
  readonly axis?: Axis;
  /** How many items the list has. */
  readonly count: number;
  /** The key of item `index`. Sizes and the scroll anchor follow keys, not indexes. */
  readonly key: (index: number) => string;
  /** The size of an item not measured yet. */
  readonly estimate: number | ((index: number) => number);
  /** Equal-width lanes; a row is as tall as its tallest item. Default 1. */
  readonly lanes?: number;
  /** Pixels between rows. */
  readonly gap?: number;
  /** Extra rows rendered on each side of the view; default 2. */
  readonly overscan?: number;
  /** Explicit override of the measured margin: content pixels before the list. */
  readonly scrollMargin?: number;
  /** Parts of the view covered by sticky chrome; scrolls to an item keep it clear of them. */
  readonly padding?: { readonly start?: number; readonly end?: number };
  /** Indexes always rendered, flagged sticky. */
  readonly sticky?: readonly number[];
  /** Replaces the default extractor; sticky and retained indexes still apply. */
  readonly extract?: RangeExtractor;
  /** "end": start at the scroller's end and follow appends and growth while there. Default "start". */
  readonly anchor?: "start" | "end";
  /** How close to the scroller's end, in px, still counts as at the end; default 2. */
  readonly atEndThreshold?: number;
  /** The viewport size before the scroller can be read (server render, first frame). */
  readonly initialRect?: Size;
  /** The first offset; "end" by default when `anchor` is "end". */
  readonly initialOffset?: number | "end";
  /** Called when index 0 enters the overscan band; re-armed by a count change. */
  readonly onReachStart?: () => void;
  /** Called when the last index enters the overscan band; re-armed by a count change. */
  readonly onReachEnd?: () => void;
  /** The frame loop; default the scroller document's runtime frame. */
  readonly frame?: FrameLoop;
}

/** One rendered item. Offsets are list-relative: 0 is the list's start, margin excluded. */
export interface VirtualItem {
  readonly key: string;
  readonly index: number;
  /** Start of the item's row along the axis. */
  readonly start: number;
  readonly size: number;
  readonly end: number;
  readonly lane: number;
  readonly sticky: boolean;
  /** Rendered only because of `retain()`. */
  readonly retained: boolean;
}

/** What a frame of the virtualizer renders. */
export interface VirtualSnapshot {
  readonly items: readonly VirtualItem[];
  readonly range: Range;
  /** The list's size along the axis; size its spacer with it. */
  readonly total: number;
  readonly scrolling: boolean;
  readonly atEnd: boolean;
}

/** Options of the scroll methods that bring an item into view. */
export interface ScrollToItemOptions {
  readonly align?: VirtualizerAlign;
  readonly behavior?: ScrollBehavior;
}

/** The handle `createVirtualizer` returns. */
export interface Virtualizer extends ReadableStore<VirtualSnapshot> {
  /** Idempotent; count or key changes run anchoring. Call it with the latest options on every render. */
  update(options: VirtualizerOptions): void;
  /** Stable ref callback for rendered items; reads `data-key` when a size arrives. */
  readonly measure: (el: Element | null) => void;
  scrollToIndex(index: number, options?: ScrollToItemOptions): void;
  scrollToKey(key: string, options?: ScrollToItemOptions): void;
  /** Scrolls to a list-relative offset. */
  scrollToOffset(offset: number, options?: { behavior?: ScrollBehavior }): void;
  /** Scrolls to the scroller's end, past any content after the list. */
  scrollToEnd(options?: { behavior?: ScrollBehavior }): void;
  /** Resolves a lazy scroller after the host's commit; cheap when already bound. */
  connect(): void;
  /** Keeps these keys rendered until the returned release runs (focus, drag); ref-counted. */
  retain(keys: readonly string[]): () => void;
  /** The track a dnd zone reads: every row, mounted or not. */
  readonly source: TrackSource;
  dispose(): void;
}

/** A scroll the engine is driving until two frames agree on its target. */
type Goal = [target: () => number | null, behavior: ScrollBehavior, last: number | null, frames: number];

/** Frames a goal may chase a moving target before it gives up. */
const GOAL_FRAMES = 60;

const resolve = <T>(value: T | (() => T)): T => (typeof value === "function" ? (value as () => T)() : value);
const isWindow = (target: Element | Window): target is Window => (target as Window).window === target;
const sameNums = (a?: readonly number[], b?: readonly number[]) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
const runAll = (fns: Iterable<() => void>) => {
  for (const fn of fns) fn();
};

/**
 * Creates a virtualizer. Without a scroller (a server render, a ref not attached yet) the
 * snapshot is computed from `initialRect` and `initialOffset`; the engine binds to the
 * scroller on the first `connect`, `update`, `measure` or scroll call that resolves one.
 *
 * The scroller should have `overflow-anchor: none`: the engine keeps the view still itself.
 */
export function createVirtualizer(initial: VirtualizerOptions): Virtualizer {
  let opts = initial;
  let vertical = true;
  let lanes = 1;
  let gap = 0;
  let keys: string[] = [];
  let keyIndex: Map<string, number> | null = null;
  const sizes = new Map<string, number>();
  let index!: SizeIndexWriter;
  let version = 0;
  let track: ItemTrack | null = null;

  const view = { start: 0, size: 0 };
  /** Content after the list in the same scroller: padding, a footer, the rest of a page. */
  let trailing = 0;
  /** A different `trailing` seen by the last read, until a second read agrees. */
  let trailingSeen: number | null = null;
  let margin = 0;
  let marginDirty = true;
  let scrolling = false;
  let shift = 0;
  let follow = false;
  let goal: Goal | null = null;
  let write: readonly [to: number, behavior: ScrollBehavior] | null = null;
  let armedStart = true;
  let armedEnd = true;
  const retained = new Map<string, number>();
  let itemsVersion = 0;
  let lastItemsVersion = -1;
  let lastExtract: VirtualizerOptions["extract"];
  let lastSticky: readonly number[] | undefined;

  let target: Element | Window | null = null;
  let scroller: Scroller | null = null;
  let frame: FrameLoop | null = null;
  let stopJobs: (() => void) | null = null;
  const unbind: (() => void)[] = [];
  let hold: (() => void) | null = null;
  let disposed = false;
  const observed = new Map<Element, () => void>();
  /** Observed elements whose first size has not arrived yet; a driven scroll waits for them. */
  const unsized = new Set<Element>();
  let sweepDue = false;

  const store = createStore<VirtualSnapshot, VirtualSnapshot>((_, next) => next, {
    items: [],
    range: { start: 0, end: 0, offset: 0, size: 0, total: 0 },
    total: 0,
    scrolling: false,
    atEnd: true,
  });

  const estimateOf = (i: number) => {
    const e = opts.estimate;
    return sanitizeSize(typeof e === "number" ? e : e(i));
  };
  const itemSize = (i: number) => sizes.get(keys[i] ?? "") ?? estimateOf(i);
  const rowCount = () => Math.ceil(keys.length / lanes);
  const rowSize = (row: number) => {
    let tallest = 0;
    for (let i = row * lanes; i < Math.min(keys.length, (row + 1) * lanes); i += 1) tallest = Math.max(tallest, itemSize(i));
    return tallest + (row < rowCount() - 1 ? gap : 0);
  };
  const slotOf = (key: string) => {
    if (keyIndex === null) {
      keyIndex = new Map();
      keys.forEach((k, i) => keyIndex!.set(k, i));
    }
    return keyIndex.get(key) ?? -1;
  };
  const rowOf = (slot: number) => Math.floor(slot / lanes);
  const rowOfKey = (key: string) => {
    const slot = slotOf(key);
    return slot < 0 ? -1 : rowOf(slot);
  };
  const maxStart = () => Math.max(0, index.total() + trailing - view.size);
  const isAtEnd = () => view.start + view.size >= index.total() + trailing - (opts.atEndThreshold ?? 2);
  const clampOffset = (value: number, max = maxStart()) => Math.min(Math.max(0, value), max);
  const listElement = (source = opts) => resolve(source.element ?? null);

  function readOptions() {
    vertical = (opts.axis ?? "y") !== "x";
    lanes = normalizeCount(opts.lanes ?? 1) || 1;
    gap = sanitizeSize(opts.gap ?? 0);
  }

  function scanKeys() {
    const count = normalizeCount(opts.count);
    let i = 0;
    if (count === keys.length) {
      while (i < count && keys[i] === opts.key(i)) i += 1;
      if (i === count) return keys;
    }
    const next = i > 0 ? keys.slice(0, i) : [];
    for (; i < count; i += 1) next.push(opts.key(i));
    return next;
  }

  function rebuild(next: string[]) {
    keys = next;
    keyIndex = null;
    if (sizes.size > next.length * 2 + 64) {
      const alive = new Set(next);
      for (const k of sizes.keys()) {
        if (!alive.has(k)) sizes.delete(k);
      }
    }
    index = sizes.size === 0 && gap === 0 && typeof opts.estimate === "number"
      ? createUniformSizeIndex({ count: rowCount(), size: estimateOf(0) })
      : createSizeIndex({ count: rowCount(), estimate: rowSize });
    version += 1;
    itemsVersion += 1;
    track = null;
  }

  /**
   * Swaps in new keys or layout and moves the view so the anchor key stays at the same pixel.
   * A start-anchored view not yet past the content above the list has no anchor: holding a row
   * still there would scroll that content away.
   */
  function rekey(next: string[]) {
    const aboveList = margin > 0 && view.start <= 0 && opts.anchor !== "end";
    const at = aboveList ? -1 : index.indexAt(view.start);
    const oldSlot = at * lanes;
    const anchorKey = at < 0 ? null : (keys[oldSlot] ?? "");
    const within = at < 0 ? 0 : view.start - index.offsetOf(at);
    const oldCount = keys.length;
    const wasAtEnd = isAtEnd();
    readOptions();
    rebuild(next);
    if (oldCount !== next.length) armedStart = armedEnd = true;
    if (opts.anchor === "end" && wasAtEnd) {
      follow = true;
      view.start = maxStart();
      return;
    }
    let restored: number | null = null;
    if (anchorKey !== null) {
      // A prepend moves the anchor by the count delta and an append leaves it: O(1) for both.
      const shifted = oldSlot + next.length - oldCount;
      const slot = next[shifted] === anchorKey ? shifted : next[oldSlot] === anchorKey ? oldSlot : -1;
      const row = slot < 0 ? rowOfKey(anchorKey) : rowOf(slot);
      if (row >= 0 && row < index.count) restored = index.offsetOf(row) + within;
    }
    // Not clamped: the browser clamps the offset itself when the list shrinks, and the read
    // pass sees the result, so a clamp here would be applied twice.
    if (restored === null) return;
    shift += restored - view.start;
    view.start = restored;
  }

  /**
   * A size arrived for `key`. Growth above the view shifts it. A view resting at the end
   * follows growth there when the list is end-anchored, and in any list when the size is a
   * row's first: that replaces the engine's estimate rather than changing the content, so a
   * reader who reached the end stays there.
   */
  function record(key: string, size: number) {
    if (sizes.get(key) === size || !isSize(size)) return;
    const first = !sizes.has(key);
    sizes.set(key, size);
    const slot = slotOf(key);
    if (slot < 0) return;
    const row = rowOf(slot);
    const before = index.sizeOf(row);
    const after = rowSize(row);
    if (after !== before) {
      if (follow || (isAtEnd() && (first || opts.anchor === "end"))) follow = true;
      else if (index.offsetOf(row) < view.start) shift += after - before;
      index.set(row, after);
      version += 1;
      itemsVersion += 1;
      track = null;
    }
    // The compute pass publishes with the shift applied; without a bound scroller there is none.
    if (frame !== null && scroller !== null) frame.request();
    else publish();
  }

  const makeItem = (i: number, sticky = false, retainedFlag = false): VirtualItem => {
    const start = index.offsetOf(rowOf(i));
    const size = itemSize(i);
    return {
      key: keys[i] ?? "",
      index: i,
      start,
      size,
      end: start + size,
      lane: i % lanes,
      sticky,
      retained: retainedFlag,
    };
  };

  function snapshotItems(range: Range, count: number) {
    const { extract, sticky: stickyOpt } = opts;
    if (!extract && !stickyOpt?.length && !retained.size) {
      const out: VirtualItem[] = [];
      for (let i = range.start; i < range.end; i += 1) out.push(makeItem(i));
      return out;
    }
    const sticky = new Set(stickyOpt);
    const base = new Set<number>(extract ? extract({ range, count }) : sticky);
    if (extract) for (const i of sticky) base.add(i);
    else for (let i = range.start; i < range.end; i += 1) base.add(i);
    const all = [...base];
    for (const key of retained.keys()) {
      const slot = slotOf(key);
      if (slot >= 0) all.push(slot);
    }
    return normalizeIndices(all, count).map((i) => makeItem(i, sticky.has(i), !base.has(i)));
  }

  const sameItems = (a: readonly VirtualItem[], b: readonly VirtualItem[]) =>
    a === b ||
    (a.length === b.length &&
      a.every((x, i) => {
        const y = b[i]!;
        return (
          x.key === y.key &&
          x.index === y.index &&
          x.start === y.start &&
          x.size === y.size &&
          x.lane === y.lane &&
          x.sticky === y.sticky &&
          x.retained === y.retained
        );
      }));

  function publish() {
    const count = keys.length;
    const rows = index.count;
    const overscan = normalizeCount(opts.overscan ?? 2);
    const totalSize = index.total();
    // Zero-size and pre-layout lists still need a seed row; before-start lists do not.
    const visible = rows > 0 && (totalSize === 0 || view.size <= 0 || view.start + view.size > 0);
    let startRow = 0;
    let endRow = 0;
    let offset = 0;
    let size = 0;
    if (visible) {
      const top = clampOffset(view.start, Math.max(0, totalSize - view.size));
      // The first visible row and the first row starting at or past the view's end, as computeRange.
      const first = index.indexAt(top);
      const last = Math.max(first + 1, index.lowerBound(top + view.size));
      startRow = Math.max(0, first - overscan);
      endRow = Math.min(rows, last + overscan);
      offset = index.offsetOf(startRow);
      size = index.offsetOf(endRow) - offset;
    }
    const range: Range = {
      start: startRow * lanes,
      end: Math.min(count, endRow * lanes),
      offset,
      size,
      total: totalSize,
    };
    const previous = store.get();
    const r = previous.range;
    const sameBounds = r.start === range.start && r.end === range.end;
    const canReuseItems =
      sameBounds &&
      itemsVersion === lastItemsVersion &&
      opts.extract === lastExtract &&
      sameNums(opts.sticky, lastSticky);
    const items = canReuseItems ? previous.items : snapshotItems(range, count);
    if (!canReuseItems) {
      lastItemsVersion = itemsVersion;
      lastExtract = opts.extract;
      lastSticky = opts.sticky;
    }
    const atEnd = isAtEnd();
    const changed =
      !sameBounds ||
      !sameItems(items, previous.items) ||
      r.offset !== offset ||
      r.size !== size ||
      previous.total !== totalSize ||
      previous.scrolling !== scrolling ||
      previous.atEnd !== atEnd;
    if (changed) store.dispatch({ items, range, total: totalSize, scrolling, atEnd });
    if (scroller !== null && count > 0 && visible) {
      if (range.start === 0 && armedStart) {
        armedStart = false;
        opts.onReachStart?.();
      }
      if (range.end === count && armedEnd) {
        armedEnd = false;
        opts.onReachEnd?.();
      }
    }
    return changed;
  }

  /**
   * The document shows the last published total, and for a frame it can show less or more: a row
   * that grew overflows the list until its size arrives, and a host may commit a total late. So a
   * new value counts only once a second read agrees and no recorded size waits to be published.
   */
  function readTrailing(from: Scroller) {
    const { total } = store.get();
    const extent = from.extent();
    const next = Math.max(0, (vertical ? extent.height : extent.width) - margin - total);
    if (Math.abs(next - trailing) <= 1) {
      trailingSeen = null;
      return;
    }
    const agreed = trailingSeen !== null && Math.abs(next - trailingSeen) <= 1 && index.total() === total;
    trailingSeen = agreed ? null : next;
    if (agreed) trailing = next;
    else frame?.request();
  }

  function readPass() {
    bind();
    if (scroller === null) return;
    if (sweepDue) {
      sweepDue = false;
      for (const [el, off] of observed) {
        if (!el.isConnected) {
          off();
          observed.delete(el);
          unsized.delete(el);
        }
      }
    }
    const offset = scroller.offset();
    const box = scroller.viewport();
    const size = vertical ? box.height : box.width;
    if (size !== view.size) marginDirty = true;
    view.size = size;
    const at = vertical ? offset.y : offset.x;
    if (opts.scrollMargin !== undefined) margin = opts.scrollMargin;
    else if (marginDirty) {
      marginDirty = false;
      const el = listElement();
      if (el === null) margin = 0;
      else {
        const rect = el.getBoundingClientRect();
        margin = (vertical ? rect.top - box.y : rect.left - box.x) + at;
      }
    }
    view.start = at - margin;
    readTrailing(scroller);
    scrolling = isScrolling(scroller.target);
  }

  function computePass() {
    if (scroller === null) return;
    if (follow) {
      follow = false;
      shift = 0;
      goal = [maxStart, "instant", null, 0];
    } else if (shift !== 0) {
      view.start += shift;
      shift = 0;
      write = [view.start, "instant"];
    }
    if (goal !== null) chase(goal);
    publish();
    const busy = goal !== null || scrolling;
    if (busy) hold ??= frame!.keepAlive();
    else if (hold !== null) {
      hold();
      hold = null;
    }
  }

  /** One frame of a driven scroll: re-aim when the target moved, settle when two frames agree. */
  function chase(g: Goal) {
    const to = g[0]();
    g[3] += 1;
    let awaiting = unsized.size > 0 && [...unsized].some((el) => el.isConnected);
    if (to === null || g[3] > GOAL_FRAMES || (to === g[2] && Math.abs(view.start - to) <= 1 && !awaiting)) {
      goal = null;
      return;
    }
    if (to !== g[2] || g[1] !== "smooth") {
      if (to !== g[2]) g[3] = 0;
      g[2] = to;
      write = [to, g[1]];
      if (g[1] !== "smooth") view.start = to;
    }
  }

  function writePass() {
    if (write === null || scroller === null) return;
    const to = write[0] + margin;
    scroller.scrollTo(vertical ? { y: to } : { x: to }, write[1]);
    write = null;
  }

  function bind() {
    if (disposed) return;
    const next = resolve(opts.scroller);
    if (next === target) return;
    runAll(unbind.splice(0));
    target = next;
    scroller = next === null ? null : scrollerOf(next);
    if (next === null || scroller === null) return;
    const win = isWindow(next);
    const doc = win ? next.document : next.ownerDocument;
    const own = opts.frame === undefined;
    frame ??= opts.frame ?? frameLoopOf(doc);
    const loop = frame;
    if (stopJobs === null) {
      const jobs = [
        loop.job({ kind: "read", name: "virtualizer-read", run: readPass }),
        loop.job({ kind: "compute", beat: "intent", name: "virtualizer", run: computePass }),
        loop.job({ kind: "write", name: "virtualizer-write", run: writePass }),
      ];
      stopJobs = () => runAll(jobs);
    }
    const wake = () => {
      marginDirty = true;
      loop.request();
    };
    // The document frame already runs on a scroll; another loop needs to hear about it.
    unbind.push(
      onScroll(next, () => (own ? undefined : loop.request())),
      win ? listen(next, "resize", wake) : observeSize(next, wake),
    );
    const el = listElement();
    if (el !== null) unbind.push(observeSize(el, wake));
    marginDirty = true;
    loop.request();
  }

  function aim(target: () => number | null, behavior: ScrollBehavior | undefined) {
    goal = [target, behavior ?? "auto", null, 0];
    bind();
    frame?.request();
  }

  function scrollToKey(key: string, options?: ScrollToItemOptions) {
    const padding = { start: opts.padding?.start ?? 0, end: opts.padding?.end ?? 0 };
    aim(() => {
      const row = rowOfKey(key);
      return row < 0 ? null : alignedOffset(index, row, options?.align ?? "auto", view, padding);
    }, options?.behavior);
  }

  function retain(list: readonly string[]) {
    for (const key of list) retained.set(key, (retained.get(key) ?? 0) + 1);
    itemsVersion += 1;
    publish();
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      for (const key of list) {
        const n = (retained.get(key) ?? 1) - 1;
        if (n > 0) retained.set(key, n);
        else retained.delete(key);
      }
      itemsVersion += 1;
      publish();
    };
  }

  const measure = (el: Element | null) => {
    if (el === null) {
      sweepDue = true;
      frame?.request();
      return;
    }
    if (observed.has(el) || disposed) return;
    // Without a ResizeObserver no size will come, so there is nothing to wait for.
    if (typeof ((el.ownerDocument.defaultView ?? globalThis) as { ResizeObserver?: unknown }).ResizeObserver === "function") unsized.add(el);
    observed.set(
      el,
      observeSize(el, (size) => {
        unsized.delete(el);
        // A removed row reports a zero size; its last size is still the one it had.
        if (!el.isConnected) return;
        const key = el.getAttribute("data-key");
        if (key !== null) record(key, vertical ? size.height : size.width);
      }),
    );
    bind();
  };

  readOptions();
  rebuild(scanKeys());
  const rect = initial.initialRect;
  view.size = rect === undefined ? 0 : vertical ? rect.height : rect.width;
  const first = initial.initialOffset ?? (initial.anchor === "end" ? "end" : 0);
  view.start = first === "end" ? maxStart() : Math.max(0, first);
  publish();
  if (first === "end" || first > 0) aim(first === "end" ? maxStart : () => first, "instant");
  else bind();

  const source: TrackSource = {
    track: () => (track ??= trackOf(index, (i) => keys[i] ?? "", slotOf, lanes, version, keys.length, itemSize)),
    origin(): Point {
      if (scroller === null) return { x: 0, y: 0 };
      const box = scroller.viewport();
      const offset = scroller.offset();
      return {
        x: box.x - offset.x + (vertical ? 0 : margin),
        y: box.y - offset.y + (vertical ? margin : 0),
      };
    },
    retain,
    reveal: (i) => scrollToKey(keys[clampIndex(i, keys.length)] ?? "", { behavior: "instant" }),
  };

  return {
    get: store.get,
    subscribe: store.subscribe,
    update(next) {
      if (disposed) return;
      const previous = opts;
      opts = next;
      const keysNext = scanKeys();
      const keysChanged = keysNext !== keys;
      const layout =
        (normalizeCount(next.lanes ?? 1) || 1) !== lanes ||
        sanitizeSize(next.gap ?? 0) !== gap ||
        (typeof next.estimate === "number" && next.estimate !== previous.estimate) ||
        ((next.axis ?? "y") !== "x") !== vertical;
      if (layout || keysChanged) rekey(keysNext);
      const marginConfigChanged =
        listElement(next) !== listElement(previous) ||
        next.scrollMargin !== previous.scrollMargin ||
        layout;
      if (marginConfigChanged || (next.element !== undefined && next.scrollMargin === undefined)) {
        marginDirty = true;
      }
      const prevTarget = target;
      bind();
      const changed = publish();
      if (layout || keysChanged || marginConfigChanged || target !== prevTarget || changed) {
        frame?.request();
      }
    },
    measure,
    connect: bind,
    scrollToIndex(i, options) {
      if (keys.length > 0) scrollToKey(keys[clampIndex(i, keys.length)]!, options);
    },
    scrollToKey,
    scrollToOffset(offset, options) {
      aim(() => clampOffset(offset), options?.behavior);
    },
    scrollToEnd(options) {
      aim(maxStart, options?.behavior);
    },
    retain,
    source,
    dispose() {
      if (disposed) return;
      disposed = true;
      runAll(unbind);
      runAll(observed.values());
      observed.clear();
      unsized.clear();
      stopJobs?.();
      hold?.();
      hold = null;
    },
  };
}
