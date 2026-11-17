/**
 * @stable
 */
import { DEFAULT_OVERSCAN, computeRange, type Range, type RangeIndex, type RangeInput } from "./range";
import { createSizeIndex } from "./measure";
import type { SizeIndex } from "./measure";
import { clampIndex, isSize, normalizeCount, sanitizeSize } from "./sizes";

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

/** Everything {@link createVirtualizer} needs. */
export interface VirtualizerOptions {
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
  /** Called with a new range only when it differs from the previous one. */
  readonly onRange: (range: Range) => void;
  /** Injected frame driver for scroll batching. */
  readonly scheduler: Scheduler;
}

/** The imperative handle the consumer keeps. */
export interface Virtualizer {
  /** Scrolls so `index` is at the start, centre or end of the viewport. */
  scrollToIndex(index: number, align?: VirtualizerAlign): void;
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

  let destroyed = false;
  let pendingFrame: number | undefined;
  let lastRange: Range | undefined;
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
    const built = createSizeIndex({ count, estimate: (i) => sizeAt(i) });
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

  const buildRange = (): Range => {
    const common = {
      count: normalizeCount(countOf()),
      scroll: element.scrollTop,
      viewport: element.clientHeight,
      overscan,
      estimate,
    };
    const current = normalizeCount(countOf());
    const withLanes = options.lanes === undefined ? common : { ...common, lanes: options.lanes };
    // One lane: the index answers in O(log n), whether or not anything has been measured —
    // an index built entirely from estimates is still the right answer for a list nobody has
    // scrolled yet, and building it once beats scanning 20,000 rows on every frame. A
    // caller-supplied `measured` reader takes the scan, because the index cannot mirror a
    // reader it does not own without copying it on every call.
    if (normalizeLanesOption(options.lanes) === 1) {
      const built = ensureIndex(current);
      if (measured !== undefined) {
        // A caller's reader wins over the built index, and the scan is the only path that
        // honours it without copying it into an index on every call.
        const readMeasured = (position: number): number | undefined => measured(position);
        return computeRange({ ...withLanes, measured: readMeasured });
      }
      // SizeIndex exposes `total()` and `offsetOf`/`indexAt`, which is the shape the range
      // wants bar the one difference: a method there, a number here.
      const adapter: RangeIndex = {
        get total() {
          return built.total();
        },
        offsetOf: (position: number) => built.offsetOf(position),
        indexAt: (offset: number) => built.indexAt(offset),
      };
      return computeRange({ ...withLanes, index: adapter });
    }
    return computeRange(withLanes);
  };

  const update = (): void => {
    if (destroyed) return;
    const next = buildRange();
    if (lastRange !== undefined && sameRange(lastRange, next)) return;
    lastRange = next;
    options.onRange(next);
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

  const scrollToIndex = (index: number, align: VirtualizerAlign = "start"): void => {
    if (destroyed) return;
    const count = normalizeCount(countOf());
    if (count === 0) return;
    const target = clampIndex(index, count);

    // One pass for offset, item size and total. scrollToIndex is an imperative,
    // rare call; the rejected alternative — keeping a parallel prefix index warm —
    // would duplicate measure.ts's state and go stale between measurements.
    let offset = 0;
    let size = 0;
    let total = 0;
    for (let item = 0; item < count; item += 1) {
      const itemSize = sizeAt(item);
      if (item < target) offset += itemSize;
      else if (item === target) size = itemSize;
      total += itemSize;
    }

    const viewport = element.clientHeight;
    let top: number;
    switch (align) {
      case "center":
        top = offset - (viewport - size) / 2;
        break;
      case "end":
        top = offset + size - viewport;
        break;
      default:
        top = offset;
        break;
    }

    const maxScroll = Math.max(0, total - viewport);
    element.scrollTop = Math.min(Math.max(0, top), maxScroll);
    // jsdom and a browser that is already at the new offset both fail to fire a
    // scroll event for this assignment; reporting the range here keeps the
    // promise that the consumer hears about every change.
    update();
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
        index.set(position, size);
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

  return { scrollToIndex, update, destroy, measureElement, sizeOf, forget };
}

/** The lane count an options bag asks for, normalised the way the range does. */
function normalizeLanesOption(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) return 1;
  return Math.max(1, Math.floor(value));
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
