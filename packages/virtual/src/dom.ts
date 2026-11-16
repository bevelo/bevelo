/**
 * @stable
 */
import { DEFAULT_OVERSCAN, computeRange, type Range, type RangeInput } from "./range";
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

  const sizeAt = (index: number): number => {
    const size = measured?.(index);
    if (isSize(size)) return size;
    return sanitizeSize(estimate(index));
  };

  const buildRange = (): Range => {
    const common = {
      count: normalizeCount(countOf()),
      scroll: element.scrollTop,
      viewport: element.clientHeight,
      overscan,
      estimate,
    };
    const input: RangeInput = measured === undefined ? common : { ...common, measured };
    return computeRange(input);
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
    if (pendingFrame !== undefined) {
      scheduler.cancel(pendingFrame);
      pendingFrame = undefined;
    }
  };

  return { scrollToIndex, update, destroy };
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
