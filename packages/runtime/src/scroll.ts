// Scroll containers, element or window, behind one interface; the shared size
// observer; and the one autoscroll loop. A Scroller is cached per target, so every
// engine that scrolls the same container shares one native listener.
//
// Methods name the frame pass they belong to. A Scroller does not defer its own
// reads or writes: the caller runs `offset()` in a read pass and `scrollBy()` in a
// write pass, which is how the autoscroll loop below orders them.
//
// @experimental — may change in any minor release.

import { getDocumentRuntime } from "./document-runtime";
import type { AutoscrollPolicy, Axis, ItemTrack } from "./pure/geometry";
import { autoscrollVelocity, defaultAutoscroll } from "./pure/geometry";
import type { FrameLoop, Point, Rect, Size } from "./types";

/** One scroll container, element or window. Cached per target, so every engine shares one listener. */
export interface Scroller {
  readonly target: Element | Window;
  /** Read pass: the scroll offset. */
  offset(): Point;
  /** Read pass: the scrollable content size (scrollWidth/scrollHeight). */
  extent(): Size;
  /** Read pass: the client box in viewport coordinates; the window is (0, 0, innerWidth, innerHeight). */
  viewport(): Rect;
  /** Read pass: whether the container can still move along `axis` in `direction`. */
  canScroll(axis: Axis, direction: -1 | 1): boolean;
  /** Write pass: scrolls to the given offsets; a missing axis stays where it is. */
  scrollTo(to: Partial<Point>, behavior?: ScrollBehavior): void;
  /** Write pass: scrolls by a delta at once; deltas in one frame add. */
  scrollBy(by: Point): void;
  /** Calls `listener` with the new offset in the read pass of the frame after a scroll. */
  onScroll(listener: (offset: Point) => void): () => void;
  /** True from the first scroll event until scrollend, or until 150 ms pass with no scroll event. */
  scrolling(): boolean;
}

/** Scrolling ends this long after the last scroll event when the browser sends no scrollend. */
const SCROLL_IDLE_MS = 150;

/** Sub-pixel slack for "can still scroll": layouts report fractional offsets and extents. */
const EDGE_SLACK_PX = 0.5;

const scrollers = new WeakMap<Element | Window, Scroller>();

function isWindow(target: Element | Window): target is Window {
  return (target as Window).window === target;
}

function documentOf(target: Element | Window): Document {
  return isWindow(target) ? target.document : target.ownerDocument;
}

/** The metrics both kinds of scroller answer from. */
interface ScrollMetrics {
  offset(): Point;
  extent(): Size;
  client(): Size;
  viewport(): Rect;
  scrollTo(options: ScrollToOptions): void;
  scrollBy(options: ScrollToOptions): void;
}

function windowMetrics(view: Window): ScrollMetrics {
  const root = (): Element => view.document.scrollingElement ?? view.document.documentElement;
  return {
    offset: () => ({ x: view.scrollX, y: view.scrollY }),
    extent: () => ({ width: root().scrollWidth, height: root().scrollHeight }),
    // The scrollable capacity excludes scrollbars, which innerWidth/innerHeight include.
    client: () => ({ width: root().clientWidth, height: root().clientHeight }),
    viewport: () => ({ x: 0, y: 0, width: view.innerWidth, height: view.innerHeight }),
    scrollTo: (options) => view.scrollTo(options),
    scrollBy: (options) => view.scrollBy(options),
  };
}

function elementMetrics(el: Element): ScrollMetrics {
  return {
    offset: () => ({ x: el.scrollLeft, y: el.scrollTop }),
    extent: () => ({ width: el.scrollWidth, height: el.scrollHeight }),
    client: () => ({ width: el.clientWidth, height: el.clientHeight }),
    viewport() {
      const box = el.getBoundingClientRect();
      return { x: box.left + el.clientLeft, y: box.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
    },
    scrollTo(options) {
      if (typeof el.scrollTo === "function") {
        el.scrollTo(options);
        return;
      }
      if (options.left !== undefined) el.scrollLeft = options.left;
      if (options.top !== undefined) el.scrollTop = options.top;
    },
    scrollBy(options) {
      if (typeof el.scrollBy === "function") {
        el.scrollBy(options);
        return;
      }
      el.scrollLeft += options.left ?? 0;
      el.scrollTop += options.top ?? 0;
    },
  };
}

function createScroller(target: Element | Window): Scroller {
  const doc = documentOf(target);
  const view = doc.defaultView;
  const metrics = isWindow(target) ? windowMetrics(target) : elementMetrics(target);
  const listeners = new Set<{ readonly listener: (offset: Point) => void }>();

  let attached = false;
  let dirty = false;
  let active = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let stopJob: (() => void) | null = null;

  function clearIdle(): void {
    if (idleTimer === undefined) return;
    (view ?? globalThis).clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  function onNativeScroll(): void {
    active = true;
    clearIdle();
    idleTimer = (view ?? globalThis).setTimeout(() => {
      idleTimer = undefined;
      active = false;
    }, SCROLL_IDLE_MS);
    if (listeners.size === 0) return;
    dirty = true;
    getDocumentRuntime(doc).frame.request();
  }

  function onNativeScrollEnd(): void {
    clearIdle();
    active = false;
  }

  // The native listeners live as long as the scroller once something asked for scroll
  // state; the cache is weak, so they go with the target.
  function attach(): void {
    if (attached) return;
    attached = true;
    target.addEventListener("scroll", onNativeScroll, { passive: true });
    target.addEventListener("scrollend", onNativeScrollEnd, { passive: true });
  }

  function deliver(): void {
    if (!dirty) return;
    dirty = false;
    const offset = metrics.offset();
    for (const record of [...listeners]) {
      if (listeners.has(record)) record.listener(offset);
    }
  }

  function canScroll(axis: Axis, direction: -1 | 1): boolean {
    const offset = axis === "x" ? metrics.offset().x : metrics.offset().y;
    if (direction < 0) return offset > EDGE_SLACK_PX;
    const extent = metrics.extent();
    const client = metrics.client();
    const room = axis === "x" ? extent.width - client.width : extent.height - client.height;
    return offset < room - EDGE_SLACK_PX;
  }

  return {
    target,
    offset: metrics.offset,
    extent: metrics.extent,
    viewport: metrics.viewport,
    canScroll,
    scrollTo(to, behavior) {
      const options: ScrollToOptions = {};
      if (to.x !== undefined) options.left = to.x;
      if (to.y !== undefined) options.top = to.y;
      if (behavior !== undefined) options.behavior = behavior;
      metrics.scrollTo(options);
    },
    scrollBy(by) {
      if (by.x === 0 && by.y === 0) return;
      metrics.scrollBy({ left: by.x, top: by.y, behavior: "instant" });
    },
    onScroll(listener) {
      attach();
      const record = { listener };
      listeners.add(record);
      if (stopJob === null) {
        stopJob = getDocumentRuntime(doc).frame.job({ kind: "read", beat: "measure", name: "scroller", run: deliver });
      }
      return () => {
        if (!listeners.delete(record)) return;
        if (listeners.size === 0 && stopJob !== null) {
          stopJob();
          stopJob = null;
          dirty = false;
        }
      };
    },
    scrolling() {
      attach();
      return active;
    },
  };
}

/** The cached scroller for `target`; every caller for the same target gets the same object. */
export function scrollerOf(target: Element | Window): Scroller {
  let scroller = scrollers.get(target);
  if (scroller === undefined) {
    scroller = createScroller(target);
    scrollers.set(target, scroller);
  }
  return scroller;
}

const SCROLLABLE = /(auto|scroll|overlay)/;

/** Scrollable ancestors, nearest first, ending with the window scroller. */
export function scrollParents(el: Element): Scroller[] {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  const found: Scroller[] = [];
  for (let node = el.parentElement; node !== null; node = node.parentElement) {
    // The root and body scroll as the window, which closes the list.
    if (node === doc.documentElement || node === doc.body) break;
    const style = view?.getComputedStyle(node);
    // The shorthand too: some environments compute it without expanding the longhands.
    if (style !== undefined && SCROLLABLE.test(style.overflow + " " + style.overflowX + " " + style.overflowY)) {
      found.push(scrollerOf(node));
    }
  }
  if (view !== null) found.push(scrollerOf(view));
  return found;
}

/** One subscription to an element's size. */
interface SizeSubscriber {
  readonly onSize: (size: Size) => void;
  readonly box: "border-box" | "content-box";
}

/** The shared observer of one document. */
interface SizeHub {
  readonly observer: ResizeObserver;
  readonly subscribers: Map<Element, Set<SizeSubscriber>>;
  /** The latest entry per element, so a late subscriber gets the current size. */
  readonly latest: Map<Element, ResizeObserverEntry>;
  /** Deliveries owed in the next read pass. */
  readonly owed: Map<Element, Set<SizeSubscriber>>;
  stopJob: (() => void) | null;
}

const hubs = new WeakMap<Document, SizeHub>();

function sizeOf(entry: ResizeObserverEntry, box: "border-box" | "content-box"): Size {
  // Inline size maps to width and block size to height: horizontal writing modes.
  const boxes = box === "border-box" ? entry.borderBoxSize : entry.contentBoxSize;
  const first = boxes?.[0];
  if (first !== undefined) return { width: first.inlineSize, height: first.blockSize };
  return { width: entry.contentRect.width, height: entry.contentRect.height };
}

function hubFor(doc: Document): SizeHub | null {
  const existing = hubs.get(doc);
  if (existing !== undefined) return existing;
  const Observer = (doc.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver;
  if (Observer === undefined) return null;
  const frame = getDocumentRuntime(doc).frame;
  const hub: SizeHub = {
    observer: new Observer((entries) => {
      for (const entry of entries) {
        hub.latest.set(entry.target, entry);
        const subscribers = hub.subscribers.get(entry.target);
        if (subscribers !== undefined) hub.owed.set(entry.target, new Set(subscribers));
      }
      frame.request();
    }),
    subscribers: new Map(),
    latest: new Map(),
    owed: new Map(),
    stopJob: null,
  };
  hub.stopJob = frame.job({
    kind: "read",
    beat: "measure",
    name: "observe-size",
    run() {
      if (hub.owed.size === 0) return;
      const owed = [...hub.owed];
      hub.owed.clear();
      for (const [el, targets] of owed) {
        const entry = hub.latest.get(el);
        const live = hub.subscribers.get(el);
        if (entry === undefined || live === undefined) continue;
        for (const subscriber of targets) {
          if (live.has(subscriber)) subscriber.onSize(sizeOf(entry, subscriber.box));
        }
      }
    },
  });
  hubs.set(doc, hub);
  return hub;
}

/**
 * One ResizeObserver per document; callbacks run in the next read pass with the entry's box size.
 * The element is observed with its border box, and each subscriber reads the box it asked for
 * from the entry. A subscriber added to an element already observed gets the latest size in the
 * next read pass. Without ResizeObserver (a server, an old test environment) nothing is called.
 */
export function observeSize(
  el: Element,
  onSize: (size: Size) => void,
  box: "border-box" | "content-box" = "border-box",
): () => void {
  const doc = el.ownerDocument;
  const hub = hubFor(doc);
  if (hub === null) return () => {};
  const subscriber: SizeSubscriber = { onSize, box };
  let subscribers = hub.subscribers.get(el);
  if (subscribers === undefined) {
    subscribers = new Set();
    hub.subscribers.set(el, subscribers);
    hub.observer.observe(el, { box: "border-box" });
  } else if (hub.latest.has(el)) {
    const owed = hub.owed.get(el) ?? new Set();
    owed.add(subscriber);
    hub.owed.set(el, owed);
    getDocumentRuntime(doc).frame.request();
  }
  subscribers.add(subscriber);
  let live = true;
  return () => {
    if (!live) return;
    live = false;
    const current = hub.subscribers.get(el);
    if (current === undefined) return;
    current.delete(subscriber);
    if (current.size > 0) return;
    hub.subscribers.delete(el);
    hub.latest.delete(el);
    hub.owed.delete(el);
    hub.observer.unobserve(el);
    if (hub.subscribers.size === 0) {
      hub.observer.disconnect();
      hub.stopJob?.();
      hubs.delete(doc);
    }
  };
}

/** Frames longer than this pay out at most this much scroll, so a paused tab does not jump. */
const MAX_TICK_MS = 100;

/** One scroller's sample for the current frame. */
interface AutoscrollSample {
  readonly scroller: Scroller;
  readonly frame: Rect;
  readonly room: { readonly up: boolean; readonly down: boolean; readonly left: boolean; readonly right: boolean };
}

/**
 * The one autoscroll loop: read pointer and frames, compute velocity, scrollBy in the write pass.
 * Holds frame.keepAlive() only while some velocity is non-zero.
 *
 * Read pass: `pointer()` and each scroller's viewport and remaining room. Compute pass: the
 * velocity per scroller, where on each axis only the nearest scroller (first in `scrollers()`)
 * with a non-zero velocity moves. Write pass: `scrollBy` with velocity times the frame interval,
 * carrying the sub-pixel remainder so slow speeds still move. While nothing scrolls the loop runs
 * only on frames something else requests, such as pointer moves. Returns the idempotent stop.
 */
export function startAutoscroll(options: {
  frame: FrameLoop;
  pointer: () => Point | null;
  scrollers: () => readonly Scroller[];
  policy?: AutoscrollPolicy;
}): () => void {
  const { frame } = options;
  const policy = options.policy ?? defaultAutoscroll;
  let samples: AutoscrollSample[] = [];
  let pointer: Point | null = null;
  let velocities: { readonly scroller: Scroller; readonly velocity: Point }[] = [];
  const remainders = new Map<Scroller, { x: number; y: number }>();
  let lastWrite: number | null = null;
  let hold: (() => void) | null = null;

  const stopRead = frame.job({
    kind: "read",
    beat: "input",
    name: "autoscroll-read",
    run() {
      pointer = options.pointer();
      samples =
        pointer === null
          ? []
          : options.scrollers().map((scroller) => ({
              scroller,
              frame: scroller.viewport(),
              room: {
                up: scroller.canScroll("y", -1),
                down: scroller.canScroll("y", 1),
                left: scroller.canScroll("x", -1),
                right: scroller.canScroll("x", 1),
              },
            }));
    },
  });

  const stopCompute = frame.job({
    kind: "compute",
    beat: "intent",
    name: "autoscroll-velocity",
    run() {
      const next: { scroller: Scroller; velocity: Point }[] = [];
      let takenX = false;
      let takenY = false;
      if (pointer !== null) {
        for (const sample of samples) {
          const v = autoscrollVelocity(pointer, sample.frame, sample.room, policy);
          const x = takenX ? 0 : v.x;
          const y = takenY ? 0 : v.y;
          if (x !== 0) takenX = true;
          if (y !== 0) takenY = true;
          if (x !== 0 || y !== 0) next.push({ scroller: sample.scroller, velocity: { x, y } });
        }
      }
      velocities = next;
      if (next.length > 0) {
        hold ??= frame.keepAlive();
      } else {
        hold?.();
        hold = null;
        lastWrite = null;
        remainders.clear();
      }
    },
  });

  const stopWrite = frame.job({
    kind: "write",
    beat: "write",
    name: "autoscroll-write",
    run(now) {
      if (velocities.length === 0) return;
      const elapsed = lastWrite === null ? 0 : Math.min(MAX_TICK_MS, Math.max(0, now - lastWrite));
      lastWrite = now;
      if (elapsed === 0) return;
      for (const { scroller, velocity } of velocities) {
        const carry = remainders.get(scroller) ?? { x: 0, y: 0 };
        const wantX = carry.x + (velocity.x * elapsed) / 1000;
        const wantY = carry.y + (velocity.y * elapsed) / 1000;
        const x = Math.trunc(wantX);
        const y = Math.trunc(wantY);
        remainders.set(scroller, { x: wantX - x, y: wantY - y });
        scroller.scrollBy({ x, y });
      }
    },
  });

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopRead();
    stopCompute();
    stopWrite();
    hold?.();
    hold = null;
  };
}

/**
 * The dnd/virtual seam. A virtualizer implements it; a dnd zone consumes it. Neither package
 * imports the other.
 */
export interface TrackSource {
  /** Every row, mounted or not. */
  track(): ItemTrack;
  /** Read pass: the viewport position of track offset 0. */
  origin(): Point;
  /** Keeps these keys rendered until the returned release runs; ref-counted. */
  retain(keys: readonly string[]): () => void;
  /** Write pass: the minimal scroll that makes slot `index` visible. */
  reveal(index: number): void;
}
