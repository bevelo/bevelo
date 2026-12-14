// The live virtualizer: one list along one axis of a runtime Scroller. Sizes are kept
// per key, the Fenwick index over rows is derived from them, and every scroll the
// engine makes is a delta applied to the offset the read pass saw, so a scroll the
// user made in between is never undone.
//
// @experimental — may change in any minor release.

import { frameLoopOf, type FrameLoop } from "@bevelo/runtime";
import type { Axis, ItemTrack, Point, Size } from "@bevelo/runtime/geometry";
import { isScrolling, observeSize, onScroll, scrollerOf, type Scroller, type TrackSource } from "@bevelo/runtime/scroll";
import { createStore, type ReadableStore } from "@bevelo/runtime/store";
import {
  alignedOffset,
  anchoredStart,
  captureAnchor,
  trackOf,
  type Anchor,
  type VirtualizerAlign,
} from "../pure/anchor";
import { defaultRangeExtractor, normalizeIndices, type RangeExtractor } from "../pure/extract";
import { createSizeIndex, createUniformSizeIndex, type SizeIndexWriter } from "../pure/measure";
import type { Range } from "../pure/range";
import { isSize, normalizeCount, sanitizeSize } from "../pure/sizes";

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
  /** "end": start at the end and follow appends and growth while at the end. Default "start". */
  readonly anchor?: "start" | "end";
  /** How close to the end, in px, still counts as at the end; default 2. */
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
interface Goal {
  readonly target: () => number | null;
  readonly behavior: ScrollBehavior;
  last: number | null;
  frames: number;
}

/** Frames a goal may chase a moving target before it gives up. */
const GOAL_FRAMES = 60;

function resolve<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

function isWindow(target: Element | Window): target is Window {
  return (target as Window).window === target;
}

function sameNumberList(a: readonly number[] | undefined, b: readonly number[] | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Creates a virtualizer. Without a scroller (a server render, a ref not attached yet) the
 * snapshot is computed from `initialRect` and `initialOffset`; the engine binds to the
 * scroller on the first `connect`, `update`, `measure` or scroll call that resolves one.
 *
 * The scroller should have `overflow-anchor: none`: the engine keeps the view still itself.
 */
export function createVirtualizer(initial: VirtualizerOptions): Virtualizer {
  let opts = initial;
  let axis: Axis = "y";
  let lanes = 1;
  let gap = 0;
  let keys: string[] = [];
  let keyIndex: Map<string, number> | null = null;
  const sizes = new Map<string, number>();
  let index: SizeIndexWriter = createSizeIndex({ count: 0, estimate: () => 0 });
  let version = 0;
  let track: ItemTrack | null = null;

  const view = { start: 0, size: 0 };
  let margin = 0;
  let marginDirty = true;
  let scrolling = false;
  let shift = 0;
  let follow = false;
  let goal: Goal | null = null;
  let write: { to: number; behavior: ScrollBehavior } | null = null;
  let armedStart = true;
  let armedEnd = true;
  const retained = new Map<string, number>();
  let retainedVersion = 0;
  let lastVisible = false;
  let lastStartRow = -1;
  let lastEndRow = -1;
  let lastCount = -1;
  let lastVersion = -1;
  let lastRetainedVersion = -1;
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

  const estimateOf = (i: number): number => {
    const e = opts.estimate;
    const size = typeof e === "number" ? e : e(i);
    return sanitizeSize(size);
  };
  const itemSize = (i: number): number => sizes.get(keys[i] ?? "") ?? estimateOf(i);
  const rowCount = (): number => Math.ceil(keys.length / lanes);
  const rowSize = (row: number): number => {
    let tallest = 0;
    for (let i = row * lanes; i < Math.min(keys.length, (row + 1) * lanes); i += 1) tallest = Math.max(tallest, itemSize(i));
    return tallest + (row < rowCount() - 1 ? gap : 0);
  };
  const slotOf = (key: string): number => {
    if (keyIndex === null) {
      keyIndex = new Map();
      keys.forEach((k, i) => keyIndex!.set(k, i));
    }
    return keyIndex.get(key) ?? -1;
  };
  const rowOfKey = (key: string): number => {
    const slot = slotOf(key);
    return slot < 0 ? -1 : Math.floor(slot / lanes);
  };
  const total = (): number => index.total();
  const maxStart = (): number => Math.max(0, total() - view.size);
  const isAtEnd = (): boolean => view.start + view.size >= total() - (opts.atEndThreshold ?? 2);
  const anchorOf = (): Anchor | null =>
    keys.length === 0 ? null : captureAnchor(index, (row) => keys[row * lanes] ?? "", view);

  function readOptions(): void {
    axis = opts.axis ?? "y";
    lanes = normalizeCount(opts.lanes ?? 1) || 1;
    gap = sanitizeSize(opts.gap ?? 0);
  }

  function nextKeys(): string[] {
    const count = normalizeCount(opts.count);
    const next = new Array<string>(count);
    for (let i = 0; i < count; i += 1) next[i] = opts.key(i);
    return next;
  }

  function scanKeys(): string[] {
    const count = normalizeCount(opts.count);
    if (count !== keys.length) return nextKeys();
    const key = opts.key;
    for (let i = 0; i < count; i += 1) {
      if (keys[i] !== key(i)) return nextKeys();
    }
    return keys;
  }

  function rebuild(next: string[]): void {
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
    track = null;
  }

  /** Swaps in new keys or layout and moves the view so the anchor key stays at the same pixel. */
  function rekey(next: string[]): void {
    const anchor = anchorOf();
    const oldSlot = anchor === null ? -1 : rowOfKey(anchor.key) * lanes;
    const oldCount = keys.length;
    const wasAtEnd = isAtEnd();
    readOptions();
    rebuild(next);
    if (oldCount !== next.length) armedStart = armedEnd = true;
    const indexOf = (key: string): number => {
      // A prepend moves the anchor by the count delta and an append leaves it: O(1) for both.
      for (const at of [oldSlot + next.length - oldCount, oldSlot]) {
        if (next[at] === key) return Math.floor(at / lanes);
      }
      return rowOfKey(key);
    };
    const mode = opts.anchor ?? "start";
    if (mode === "end" && wasAtEnd) {
      follow = true;
      view.start = maxStart();
      return;
    }
    const start = anchoredStart({ mode, wasAtEnd, anchor, index, view, indexOf });
    shift += start - view.start;
    view.start = start;
  }

  /**
   * A size arrived for `key`. Growth above the view shifts it. A view resting at the end
   * follows growth there when the list is end-anchored, and in any list when the size is a
   * row's first: that replaces the engine's estimate rather than changing the content, so a
   * reader who reached the end stays there.
   */
  function record(key: string, size: number): void {
    if (sizes.get(key) === size || !isSize(size)) return;
    const first = !sizes.has(key);
    sizes.set(key, size);
    const slot = slotOf(key);
    if (slot < 0) return;
    const row = Math.floor(slot / lanes);
    const before = index.sizeOf(row);
    const after = rowSize(row);
    if (after !== before) {
      const above = index.offsetOf(row) < view.start;
      if (follow || (isAtEnd() && (first || (opts.anchor ?? "start") === "end"))) follow = true;
      else if (above) shift += after - before;
      index.set(row, after);
      version += 1;
      track = null;
    }
    // The compute pass publishes with the shift applied; without a bound scroller there is none.
    if (frame !== null && scroller !== null) frame.request();
    else publish();
  }

  function snapshotItems(range: Range, count: number): VirtualItem[] {
    if (opts.extract === undefined && (opts.sticky === undefined || opts.sticky.length === 0) && retained.size === 0) {
      const len = Math.max(0, range.end - range.start);
      const out = new Array<VirtualItem>(len);
      for (let i = range.start, j = 0; i < range.end; i += 1, j += 1) {
        const start = index.offsetOf(Math.floor(i / lanes));
        const size = itemSize(i);
        out[j] = {
          key: keys[i] ?? "",
          index: i,
          start,
          size,
          end: start + size,
          lane: i % lanes,
          sticky: false,
          retained: false,
        };
      }
      return out;
    }
    const extracted = (opts.extract ?? defaultRangeExtractor)({ range, count });
    const sticky = new Set(normalizeIndices(opts.sticky ?? [], count));
    const extra: number[] = [];
    for (const key of retained.keys()) {
      const slot = slotOf(key);
      if (slot >= 0) extra.push(slot);
    }
    const base = new Set(normalizeIndices([...extracted, ...sticky], count));
    return normalizeIndices([...base, ...extra], count).map((i) => {
      const start = index.offsetOf(Math.floor(i / lanes));
      const size = itemSize(i);
      return {
        key: keys[i] ?? "",
        index: i,
        start,
        size,
        end: start + size,
        lane: i % lanes,
        sticky: sticky.has(i),
        retained: !base.has(i),
      };
    });
  }

  function sameItems(a: readonly VirtualItem[], b: readonly VirtualItem[]): boolean {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    return a.every((x, i) => {
      const y = b[i]!;
      return x.key === y.key && x.index === y.index && x.start === y.start && x.size === y.size &&
        x.lane === y.lane && x.sticky === y.sticky && x.retained === y.retained;
    });
  }

  function publish(): void {
    const count = keys.length;
    const rows = index.count;
    const overscan = Math.max(0, Math.floor(opts.overscan ?? 2));
    const totalSize = total();
    // Zero-size and pre-layout lists still need a seed row; before-start lists do not.
    const visible = rows > 0 && (totalSize === 0 || view.size <= 0 || view.start + view.size > 0);
    let startRow = 0;
    let endRow = 0;
    let offset = 0;
    let size = 0;
    if (visible) {
      const top = Math.min(Math.max(0, view.start), maxStart());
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
    const canReuseItems =
      visible === lastVisible &&
      startRow === lastStartRow &&
      endRow === lastEndRow &&
      count === lastCount &&
      version === lastVersion &&
      retainedVersion === lastRetainedVersion &&
      opts.extract === lastExtract &&
      sameNumberList(opts.sticky, lastSticky);
    const items = canReuseItems ? previous.items : snapshotItems(range, count);
    if (!canReuseItems) {
      lastVisible = visible;
      lastStartRow = startRow;
      lastEndRow = endRow;
      lastCount = count;
      lastVersion = version;
      lastRetainedVersion = retainedVersion;
      lastExtract = opts.extract;
      lastSticky = opts.sticky;
    }
    const atEnd = isAtEnd();
    const r = previous.range;
    const same = sameItems(items, previous.items) && r.start === range.start && r.end === range.end &&
      r.offset === range.offset && r.size === range.size && previous.total === range.total &&
      previous.scrolling === scrolling && previous.atEnd === atEnd;
    if (!same) store.dispatch({ items, range, total: range.total, scrolling, atEnd });
    if (scroller === null || count === 0) return;
    if (visible) {
      if (range.start === 0 && armedStart) {
        armedStart = false;
        opts.onReachStart?.();
      }
      if (range.end === count && armedEnd) {
        armedEnd = false;
        opts.onReachEnd?.();
      }
    }
  }

  function readPass(): void {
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
    const size = axis === "y" ? box.height : box.width;
    if (size !== view.size) marginDirty = true;
    view.size = size;
    const at = axis === "y" ? offset.y : offset.x;
    if (opts.scrollMargin !== undefined) margin = opts.scrollMargin;
    else if (marginDirty) {
      marginDirty = false;
      const el = resolve(opts.element ?? null);
      if (el === null) margin = 0;
      else {
        const rect = el.getBoundingClientRect();
        margin = (axis === "y" ? rect.top - box.y : rect.left - box.x) + at;
      }
    }
    view.start = at - margin;
    scrolling = isScrolling(scroller.target);
  }

  function computePass(): void {
    if (scroller === null) return;
    if (follow) {
      follow = false;
      shift = 0;
      // The host may not have committed the larger spacer when this frame writes. Chase the
      // moving end like any other driven scroll instead of trusting one write that the browser
      // can clamp to the old scrollHeight.
      goal = { target: maxStart, behavior: "instant", last: null, frames: 0 };
    } else if (shift !== 0) {
      view.start += shift;
      shift = 0;
      write = { to: view.start, behavior: "instant" };
    }
    if (goal !== null) chase(goal);
    publish();
    const busy = goal !== null || scrolling;
    if (busy && hold === null) hold = frame!.keepAlive();
    if (!busy && hold !== null) {
      hold();
      hold = null;
    }
  }

  /** One frame of a driven scroll: re-aim when the target moved, settle when two frames agree. */
  function chase(g: Goal): void {
    const to = g.target();
    g.frames += 1;
    if (to === null || g.frames > GOAL_FRAMES) {
      goal = null;
      return;
    }
    if (to === g.last && Math.abs(view.start - to) <= 1 && !awaitingSizes()) {
      goal = null;
      return;
    }
    if (to !== g.last || g.behavior !== "smooth") {
      if (to !== g.last) g.frames = 0;
      g.last = to;
      write = { to, behavior: g.behavior };
      if (g.behavior !== "smooth") view.start = to;
    }
  }

  /** A rendered row is still waiting for its first size: the target may still move. */
  function awaitingSizes(): boolean {
    for (const el of unsized) if (el.isConnected) return true;
    return false;
  }

  function writePass(): void {
    if (write === null || scroller === null) return;
    const to = write.to + margin;
    scroller.scrollTo(axis === "y" ? { y: to } : { x: to }, write.behavior);
    write = null;
  }

  function bind(): void {
    if (disposed) return;
    const next = resolve(opts.scroller);
    if (next === target) return;
    for (const off of unbind.splice(0)) off();
    target = next;
    scroller = next === null ? null : scrollerOf(next);
    if (next === null || scroller === null) return;
    const doc = isWindow(next) ? next.document : next.ownerDocument;
    const own = opts.frame === undefined;
    frame ??= opts.frame ?? frameLoopOf(doc);
    const loop = frame;
    if (stopJobs === null) {
      const jobs = [
        loop.job({ kind: "read", beat: "measure", name: "virtualizer-read", run: readPass }),
        loop.job({ kind: "compute", beat: "intent", name: "virtualizer", run: computePass }),
        loop.job({ kind: "write", beat: "write", name: "virtualizer-write", run: writePass }),
      ];
      stopJobs = () => jobs.forEach((stop) => stop());
    }
    const wake = (): void => {
      marginDirty = true;
      loop.request();
    };
    // The document frame already runs on a scroll; another loop needs to hear about it.
    unbind.push(onScroll(next, () => (own ? undefined : loop.request())));
    if (isWindow(next)) {
      next.addEventListener("resize", wake);
      unbind.push(() => next.removeEventListener("resize", wake));
    } else unbind.push(observeSize(next, wake));
    const el = resolve(opts.element ?? null);
    if (el !== null) unbind.push(observeSize(el, wake));
    marginDirty = true;
    loop.request();
  }

  function aim(target: () => number | null, behavior: ScrollBehavior | undefined): void {
    goal = { target, behavior: behavior ?? "auto", last: null, frames: 0 };
    bind();
    frame?.request();
  }

  function scrollToKey(key: string, options: ScrollToItemOptions = {}): void {
    const padding = { start: opts.padding?.start ?? 0, end: opts.padding?.end ?? 0 };
    aim(() => {
      const row = rowOfKey(key);
      return row < 0 ? null : alignedOffset(index, row, options.align ?? "auto", view, padding);
    }, options.behavior);
  }

  function retain(list: readonly string[]): () => void {
    for (const key of list) retained.set(key, (retained.get(key) ?? 0) + 1);
    retainedVersion += 1;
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
      retainedVersion += 1;
      publish();
    };
  }

  const measure = (el: Element | null): void => {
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
        if (key !== null) record(key, axis === "y" ? size.height : size.width);
      }),
    );
    bind();
  };

  readOptions();
  rebuild(nextKeys());
  view.size = initial.initialRect === undefined ? 0 : axis === "y" ? initial.initialRect.height : initial.initialRect.width;
  const first = initial.initialOffset ?? (initial.anchor === "end" ? "end" : 0);
  view.start = first === "end" ? maxStart() : Math.max(0, first);
  publish();
  if (first === "end") aim(() => maxStart(), "instant");
  else if (first > 0) aim(() => first, "instant");
  else bind();

  const source: TrackSource = {
    track() {
      track ??= trackOf(index, (i) => keys[i] ?? "", slotOf, lanes, version, keys.length, itemSize);
      return track;
    },
    origin(): Point {
      if (scroller === null) return { x: 0, y: 0 };
      const box = scroller.viewport();
      const offset = scroller.offset();
      return axis === "y"
        ? { x: box.x - offset.x, y: box.y - offset.y + margin }
        : { x: box.x - offset.x + margin, y: box.y - offset.y };
    },
    retain,
    reveal: (i) => scrollToKey(keys[Math.min(Math.max(0, i), keys.length - 1)] ?? "", { behavior: "instant" }),
  };

  return {
    get: store.get,
    subscribe: store.subscribe,
    update(next) {
      if (disposed) return;
      const previous = opts;
      opts = next;
      const keysNext = scanKeys();
      const layout = (next.lanes ?? 1) !== (previous.lanes ?? 1) || (next.gap ?? 0) !== (previous.gap ?? 0) ||
        (typeof next.estimate === "number" && next.estimate !== previous.estimate) || (next.axis ?? "y") !== axis;
      if (layout || keysNext !== keys) rekey(keysNext);
      const prevEl = resolve(previous.element ?? null);
      const nextEl = resolve(next.element ?? null);
      const marginConfigChanged = nextEl !== prevEl || next.scrollMargin !== previous.scrollMargin || layout;
      if (marginConfigChanged || (next.element !== undefined && next.scrollMargin === undefined)) {
        marginDirty = true;
      }
      const prevTarget = target;
      bind();
      const targetChanged = target !== prevTarget;
      publish();
      if (
        layout ||
        keysNext !== keys ||
        marginConfigChanged ||
        targetChanged ||
        (next.overscan ?? 2) !== (previous.overscan ?? 2) ||
        next.extract !== previous.extract ||
        !sameNumberList(next.sticky, previous.sticky) ||
        (next.atEndThreshold ?? 2) !== (previous.atEndThreshold ?? 2)
      ) {
        frame?.request();
      }
    },
    measure,
    connect: bind,
    scrollToIndex(i, options) {
      if (keys.length > 0) scrollToKey(keys[Math.min(Math.max(0, Math.floor(i)), keys.length - 1)]!, options);
    },
    scrollToKey,
    scrollToOffset(offset, options = {}) {
      aim(() => Math.min(Math.max(0, offset), maxStart()), options.behavior);
    },
    scrollToEnd(options = {}) {
      aim(maxStart, options.behavior);
    },
    retain,
    source,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const off of unbind.splice(0)) off();
      for (const off of observed.values()) off();
      observed.clear();
      unsized.clear();
      stopJobs?.();
      hold?.();
      hold = null;
    },
  };
}
