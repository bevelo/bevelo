// Scroll containers behind one interface, scroll events per target, the shared size
// observer, and the one autoscroll loop. Scroller methods name the frame pass their
// caller runs them in; a Scroller does not defer its own reads or writes.
//
// @experimental — may change in any minor release.

import { frameLoopOf } from "./document-runtime";
import type { AutoscrollPolicy, Axis, ItemTrack } from "./pure/geometry";
import { autoscrollVelocity, defaultAutoscroll } from "./pure/geometry";
import type { FrameLoop, Point, Rect, Size } from "./types";

/** One scroll container, element or window. Cached per target, so every engine shares one. */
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

function createScroller(target: Element | Window): Scroller {
  const view = isWindow(target) ? target : null;
  const el = view === null ? (target as Element) : null;
  // The window scrolls its document's scrolling element; its scrollable capacity excludes
  // scrollbars, which innerWidth/innerHeight include.
  const box = (): Element => el ?? view!.document.scrollingElement ?? view!.document.documentElement;
  const offset = (): Point => (el === null ? { x: view!.scrollX, y: view!.scrollY } : { x: el.scrollLeft, y: el.scrollTop });
  const extent = (): Size => ({ width: box().scrollWidth, height: box().scrollHeight });

  /** A native scroll call, or the scroll offsets written by hand where an element has no such method. */
  const scroll = (method: "scrollTo" | "scrollBy", options: ScrollToOptions): void => {
    if (el === null) view![method](options);
    else if (typeof el[method] === "function") el[method](options);
    else {
      const by = method === "scrollBy";
      if (options.left !== undefined) el.scrollLeft = (by ? el.scrollLeft : 0) + options.left;
      if (options.top !== undefined) el.scrollTop = (by ? el.scrollTop : 0) + options.top;
    }
  };

  return {
    target,
    offset,
    extent,
    viewport() {
      if (el === null) return { x: 0, y: 0, width: view!.innerWidth, height: view!.innerHeight };
      const rect = el.getBoundingClientRect();
      return { x: rect.left + el.clientLeft, y: rect.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
    },
    canScroll(axis, direction) {
      const x = axis === "x";
      const at = x ? offset().x : offset().y;
      if (direction < 0) return at > EDGE_SLACK_PX;
      const room = x ? extent().width - box().clientWidth : extent().height - box().clientHeight;
      return at < room - EDGE_SLACK_PX;
    },
    scrollTo(to, behavior) {
      const options: ScrollToOptions = {};
      if (to.x !== undefined) options.left = to.x;
      if (to.y !== undefined) options.top = to.y;
      if (behavior !== undefined) options.behavior = behavior;
      scroll("scrollTo", options);
    },
    scrollBy(by) {
      if (by.x !== 0 || by.y !== 0) scroll("scrollBy", { left: by.x, top: by.y, behavior: "instant" });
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

/** The scroll events of one target: one native listener pair, shared by every subscriber. */
interface ScrollWatch {
  readonly listeners: Set<(offset: Point) => void>;
  active: boolean;
  dirty: boolean;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
  stopJob: (() => void) | null;
}

const watches = new WeakMap<Element | Window, ScrollWatch>();

/**
 * The target's watch, with its native listeners installed on first use. They live as long
 * as the target; the cache is weak, so they go with it.
 */
function watchOf(target: Element | Window): ScrollWatch {
  let watch = watches.get(target);
  if (watch !== undefined) return watch;
  const doc = documentOf(target);
  const timers = doc.defaultView ?? globalThis;
  const w: ScrollWatch = { listeners: new Set(), active: false, dirty: false, idleTimer: undefined, stopJob: null };
  const idle = (): void => {
    timers.clearTimeout(w.idleTimer);
    w.idleTimer = undefined;
    w.active = false;
  };
  target.addEventListener(
    "scroll",
    () => {
      idle();
      w.active = true;
      w.idleTimer = timers.setTimeout(idle, SCROLL_IDLE_MS);
      if (w.listeners.size === 0) return;
      w.dirty = true;
      frameLoopOf(doc).request();
    },
    { passive: true },
  );
  target.addEventListener("scrollend", idle, { passive: true });
  watches.set(target, (watch = w));
  return watch;
}

/**
 * Calls `listener` with the target's new offset in the read pass of the frame after it
 * scrolls. Returns the unsubscribe.
 */
export function onScroll(target: Element | Window, listener: (offset: Point) => void): () => void {
  const watch = watchOf(target);
  const doc = documentOf(target);
  // A wrapper per subscription, so the same function subscribed twice is two subscriptions.
  const record = (offset: Point): void => listener(offset);
  watch.listeners.add(record);
  watch.stopJob ??= frameLoopOf(doc).job({
    kind: "read",
    beat: "measure",
    name: "scroller",
    run() {
      if (!watch.dirty) return;
      watch.dirty = false;
      const offset = scrollerOf(target).offset();
      for (const next of [...watch.listeners]) if (watch.listeners.has(next)) next(offset);
    },
  });
  return () => {
    if (!watch.listeners.delete(record) || watch.listeners.size > 0) return;
    watch.stopJob?.();
    watch.stopJob = null;
    watch.dirty = false;
  };
}

/**
 * True from the target's first scroll event until scrollend, or until 150 ms pass with no
 * scroll event. The first call starts watching, so it answers false.
 */
export function isScrolling(target: Element | Window): boolean {
  return watchOf(target).active;
}

const SCROLLABLE = /(auto|scroll|overlay)/;

/** Whether `el` scrolls its own content, by its computed overflow. */
function scrolls(el: Element): boolean {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  // The shorthand too: some environments compute it without expanding the longhands.
  return style !== undefined && SCROLLABLE.test(style.overflow + " " + style.overflowX + " " + style.overflowY);
}

/**
 * Scrollable ancestors, nearest first, ending with the window scroller. With `self`, the
 * element's own scroller leads the list when it scrolls.
 */
export function scrollParents(el: Element, self = false): Scroller[] {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  const found: Scroller[] = [];
  for (let node = self ? el : el.parentElement; node !== null; node = node.parentElement) {
    // The root and body scroll as the window, which closes the list.
    if (node === doc.documentElement || node === doc.body) break;
    if (scrolls(node)) found.push(scrollerOf(node));
  }
  if (view !== null) found.push(scrollerOf(view));
  return found;
}

/** One subscription to an element's size. */
interface SizeSubscriber {
  readonly el: Element;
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
  readonly owed: Set<SizeSubscriber>;
  readonly stopJob: () => void;
}

const hubs = new WeakMap<Document, SizeHub>();

function sizeOf(entry: ResizeObserverEntry, box: "border-box" | "content-box"): Size {
  // Inline size maps to width and block size to height: horizontal writing modes.
  const first = (box === "border-box" ? entry.borderBoxSize : entry.contentBoxSize)?.[0];
  return first === undefined
    ? { width: entry.contentRect.width, height: entry.contentRect.height }
    : { width: first.inlineSize, height: first.blockSize };
}

function hubFor(doc: Document): SizeHub | null {
  const existing = hubs.get(doc);
  if (existing !== undefined) return existing;
  const Observer = (doc.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver;
  if (Observer === undefined) return null;
  const frame = frameLoopOf(doc);
  const subscribers = new Map<Element, Set<SizeSubscriber>>();
  const latest = new Map<Element, ResizeObserverEntry>();
  const owed = new Set<SizeSubscriber>();
  const hub: SizeHub = {
    observer: new Observer((entries) => {
      for (const entry of entries) {
        latest.set(entry.target, entry);
        for (const subscriber of subscribers.get(entry.target) ?? []) owed.add(subscriber);
      }
      frame.request();
    }),
    subscribers,
    latest,
    owed,
    stopJob: frame.job({
      kind: "read",
      beat: "measure",
      name: "observe-size",
      run() {
        const due = [...owed];
        owed.clear();
        for (const subscriber of due) {
          const entry = latest.get(subscriber.el);
          if (entry !== undefined && subscribers.get(subscriber.el)?.has(subscriber)) {
            subscriber.onSize(sizeOf(entry, subscriber.box));
          }
        }
      },
    }),
  };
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
  const subscriber: SizeSubscriber = { el, onSize, box };
  let subscribers = hub.subscribers.get(el);
  if (subscribers === undefined) {
    hub.subscribers.set(el, (subscribers = new Set()));
    hub.observer.observe(el, { box: "border-box" });
  } else if (hub.latest.has(el)) {
    hub.owed.add(subscriber);
    frameLoopOf(doc).request();
  }
  subscribers.add(subscriber);
  const own = subscribers;
  return () => {
    if (!own.delete(subscriber)) return;
    hub.owed.delete(subscriber);
    if (own.size > 0) return;
    hub.subscribers.delete(el);
    hub.latest.delete(el);
    hub.observer.unobserve(el);
    if (hub.subscribers.size === 0) {
      hub.observer.disconnect();
      hub.stopJob();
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
 * On each axis only the nearest scroller (first in `scrollers()`) with a non-zero velocity
 * moves, and the sub-pixel remainder carries so slow speeds still move. While nothing scrolls
 * the loop samples only on frames something else requests. Returns the idempotent stop.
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
