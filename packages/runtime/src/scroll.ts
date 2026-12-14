// Scroll containers behind one interface, scroll events per target and the shared size
// observer. The autoscroll loop is `./autoscroll`, re-exported here. Scroller methods name the frame pass their
// caller runs them in; a Scroller does not defer its own reads or writes.
//
// @experimental — may change in any minor release.

import { frameLoopOf } from "./document-runtime";
import { listen } from "./events";
import type { ItemTrack } from "./pure/geometry";
import { notifyListeners } from "./pure/store";
import type { Point, Rect, Size } from "./types";

export { canScroll, startAutoscroll } from "./autoscroll";

/** One scroll container, element or window. Cached per target, so every engine shares one. */
export interface Scroller {
  readonly target: Element | Window;
  /** Read pass: the scroll offset. */
  offset(): Point;
  /** Read pass: the scrollable content size (scrollWidth/scrollHeight). */
  extent(): Size;
  /** Read pass: the client box in viewport coordinates; the window is (0, 0, innerWidth, innerHeight). */
  viewport(): Rect;
  /** Write pass: scrolls to the given offsets; a missing axis stays where it is. */
  scrollTo(to: Partial<Point>, behavior?: ScrollBehavior): void;
  /** Write pass: scrolls by a delta at once; deltas in one frame add. */
  scrollBy(by: Point): void;
}

/** Scrolling ends this long after the last scroll event when the browser sends no scrollend. */
const SCROLL_IDLE_MS = 150;

const scrollers = /* @__PURE__ */ new WeakMap<Element | Window, Scroller>();

const isWindow = (target: Element | Window): target is Window => (target as Window).window === target;
const documentOf = (target: Element | Window) => (isWindow(target) ? target.document : target.ownerDocument);

function createScroller(target: Element | Window): Scroller {
  const view = isWindow(target) ? target : null;
  const el = view === null ? (target as Element) : null;
  const scroll = (method: "scrollTo" | "scrollBy", options: ScrollToOptions) => {
    if (typeof (target as Element)[method] === "function") (target as Element)[method](options);
    else {
      const by = method === "scrollBy";
      if (options.left !== undefined) el!.scrollLeft = (by ? el!.scrollLeft : 0) + options.left;
      if (options.top !== undefined) el!.scrollTop = (by ? el!.scrollTop : 0) + options.top;
    }
  };

  return {
    target,
    offset: () => (view !== null ? { x: view.scrollX, y: view.scrollY } : { x: el!.scrollLeft, y: el!.scrollTop }),
    extent() {
      const box = el ?? view!.document.scrollingElement ?? view!.document.documentElement;
      return { width: box.scrollWidth, height: box.scrollHeight };
    },
    viewport() {
      if (view !== null) return { x: 0, y: 0, width: view.innerWidth, height: view.innerHeight };
      const rect = el!.getBoundingClientRect();
      return { x: rect.left + el!.clientLeft, y: rect.top + el!.clientTop, width: el!.clientWidth, height: el!.clientHeight };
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

/** The scroll events of one target: subscribes a listener or polls active scroll state. */
interface ScrollWatch {
  (listener: (offset: Point) => void): () => void;
  (): boolean;
}

const watches = /* @__PURE__ */ new WeakMap<Element | Window, ScrollWatch>();

/**
 * The target's watch, with its native listeners installed on first use. Listeners
 * are detached once no `onScroll` subscriber or `isScrolling` poller uses them.
 */
function watchOf(target: Element | Window): ScrollWatch {
  const existing = watches.get(target);
  if (existing !== undefined) return existing;
  const doc = documentOf(target);
  const frame = frameLoopOf(doc);
  const timers = doc.defaultView ?? globalThis;
  const listeners = new Set<(offset: Point) => void>();
  let active = false;
  let dirty = false;
  let directPolling = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let stopJob: (() => void) | null = null;
  const idle = () => {
    timers.clearTimeout(idleTimer);
    idleTimer = undefined;
    active = false;
  };
  const unsubScroll = listen(
    target,
    "scroll",
    () => {
      idle();
      active = true;
      idleTimer = timers.setTimeout(idle, SCROLL_IDLE_MS);
      if (listeners.size === 0) return;
      dirty = true;
      frame.request();
    },
    { passive: true },
  );
  const unsubEnd = listen(target, "scrollend", idle, { passive: true });
  const watch = ((listener?: (offset: Point) => void) => {
    if (listener === undefined) {
      if (listeners.size === 0) directPolling = true;
      return active;
    }
    const record = (offset: Point) => listener(offset);
    listeners.add(record);
    stopJob ??= frame.job({
      kind: "read",
      beat: "measure",
      name: "scroller",
      run() {
        if (!dirty) return;
        dirty = false;
        notifyListeners(listeners, scrollerOf(target).offset());
      },
    });
    return () => {
      if (!listeners.delete(record) || listeners.size > 0) return;
      stopJob?.();
      stopJob = null;
      dirty = false;
      if (!directPolling) {
        idle();
        unsubScroll();
        unsubEnd();
        watches.delete(target);
      }
    };
  }) as ScrollWatch;
  watches.set(target, watch);
  return watch;
}

/**
 * Calls `listener` with the target's new offset in the read pass of the frame after it
 * scrolls. Returns the unsubscribe.
 */
export function onScroll(target: Element | Window, listener: (offset: Point) => void): () => void {
  return watchOf(target)(listener);
}

/**
 * True from the target's first scroll event until scrollend, or until 150 ms pass with no
 * scroll event. The first call starts watching, so it answers false.
 */
export function isScrolling(target: Element | Window): boolean {
  return watchOf(target)();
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

type SizeSubscriber = readonly [el: Element, onSize: (size: Size) => void, box: "border-box" | "content-box"];
type SizeHub = (el: Element, onSize: (size: Size) => void, box: "border-box" | "content-box") => () => void;

const hubs = /* @__PURE__ */ new WeakMap<Document, SizeHub>();

function hubFor(doc: Document): SizeHub | null {
  const existing = hubs.get(doc);
  if (existing !== undefined) return existing;
  const Observer = (doc.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver;
  if (Observer === undefined) return null;
  const frame = frameLoopOf(doc);
  const subscribers = new Map<Element, Set<SizeSubscriber>>();
  const latest = new Map<Element, ResizeObserverEntry>();
  const owed = new Set<SizeSubscriber>();
  const observer = new Observer((entries) => {
    for (const entry of entries) {
      latest.set(entry.target, entry);
      subscribers.get(entry.target)?.forEach((subscriber) => owed.add(subscriber));
    }
    frame.request();
  });
  const stopJob = frame.job({
    kind: "read",
    beat: "measure",
    name: "observe-size",
    run() {
      const due = [...owed];
      owed.clear();
      for (const subscriber of due) {
        const entry = latest.get(subscriber[0]);
        if (entry !== undefined && subscribers.get(subscriber[0])?.has(subscriber)) {
          const first = (subscriber[2] === "border-box" ? entry.borderBoxSize : entry.contentBoxSize)?.[0];
          subscriber[1](
            first === undefined
              ? { width: entry.contentRect.width, height: entry.contentRect.height }
              : { width: first.inlineSize, height: first.blockSize },
          );
        }
      }
    },
  });
  const hub: SizeHub = (el, onSize, box) => {
    const subscriber: SizeSubscriber = [el, onSize, box];
    let list = subscribers.get(el);
    if (list === undefined) {
      subscribers.set(el, (list = new Set()));
      observer.observe(el, { box: "border-box" });
    } else if (latest.has(el)) {
      owed.add(subscriber);
      frame.request();
    }
    list.add(subscriber);
    return () => {
      if (!list.delete(subscriber)) return;
      owed.delete(subscriber);
      if (list.size > 0) return;
      subscribers.delete(el);
      latest.delete(el);
      observer.unobserve(el);
      if (subscribers.size === 0) {
        observer.disconnect();
        stopJob();
        hubs.delete(doc);
      }
    };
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
  // A row cloned from a <template> (Solid's renderer) is still owned by the template's
  // windowless document when its ref runs; it is observed by the window it is about to join.
  const doc = el.ownerDocument.defaultView === null && typeof document !== "undefined" ? document : el.ownerDocument;
  const hub = hubFor(doc);
  return hub === null ? () => {} : hub(el, onSize, box);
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
