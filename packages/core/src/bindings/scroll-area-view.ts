// The scroll area's engine. It measures the viewport at most once per frame,
// writes the thumb geometry and the scroll progress as CSS variables, keeps
// the view at the end while sticking to it, and follows pointer input on the
// scrollbars. The viewport stays a native scroller, so the wheel, touch, keys,
// find in page and screen readers all scroll it themselves. Nothing here
// renders: per-frame values go straight to styles, and the store only hears
// about flags flipping.
//
// Internal module: not a public subpath.

import { prefersReducedMotion } from "@bevelo/dom";
import {
  EDGE_TOLERANCE,
  draggedPosition,
  edgesOf,
  followsEnd,
  mainAxis,
  maxScroll,
  overflows,
  pageDirection,
  pageLength,
  positionAt,
  scrollbarShown,
  scrollsTowardStart,
  thumbGeometry,
  wheelPixels,
} from "../primitives/scroll-area-view-logic";
import type { AxisMetrics, ScrollAreaType, ScrollAxis } from "../primitives/scroll-area-view-logic";

/** What the engine reads and writes in the primitive's state. */
export interface ScrollAreaViewModel {
  type: ScrollAreaType;
  scrollHideDelay: number;
  stickToEnd: boolean;
  /** How many scrollbars of each axis are on the page. Native scrollbars hide while any is. */
  scrollbarsX: number;
  scrollbarsY: number;
  /** Whether the scrollbars have been counted. Until then custom ones are assumed, so native ones never flash. */
  counted: boolean;
  overflowX: boolean;
  overflowY: boolean;
  atXStart: boolean;
  atXEnd: boolean;
  atYStart: boolean;
  atYEnd: boolean;
  scrollingX: boolean;
  scrollingY: boolean;
  hovering: boolean;
  visibleX: boolean;
  visibleY: boolean;
  dragging: ScrollAxis | null;
  sticking: boolean;
}

/** The keys written to the page without a render. */
export const SCROLL_AREA_LIVE_KEYS = [
  "atXStart",
  "atXEnd",
  "atYStart",
  "atYEnd",
  "scrollingX",
  "scrollingY",
  "hovering",
  "visibleX",
  "visibleY",
  "dragging",
  "sticking",
] as const satisfies readonly (keyof ScrollAreaViewModel)[];

/** How a programmatic scroll moves. "smooth" is instant when the user prefers reduced motion. */
export interface ScrollAreaScrollOptions {
  readonly behavior?: "smooth" | "instant" | undefined;
}

interface Store {
  get(): ScrollAreaViewModel;
  set(next: Partial<ScrollAreaViewModel>): void;
  /** Hears render-state changes, like the overflow flipping. */
  subscribe(listener: () => void): () => void;
}

/** The viewports whose tabindex this engine wrote, so binding again (React's StrictMode) finds its own. */
const ownTabStops = /* @__PURE__ */ new WeakSet<HTMLElement>();

/** Scroll events further apart than this end a scroll. */
const SCROLL_END_DELAY = 150;
/** A Firefox mouse wheel reports lines. */
const LINE_HEIGHT = 16;
const AXES = ["x", "y"] as const;

const NAMES = {
  x: {
    overflow: "overflowX",
    atStart: "atXStart",
    atEnd: "atXEnd",
    scrolling: "scrollingX",
    visible: "visibleX",
    thumbSize: "--scroll-area-thumb-width",
    before: "--scroll-area-overflow-x-start",
    after: "--scroll-area-overflow-x-end",
    progress: "--scroll-area-progress-x",
  },
  y: {
    overflow: "overflowY",
    atStart: "atYStart",
    atEnd: "atYEnd",
    scrolling: "scrollingY",
    visible: "visibleY",
    thumbSize: "--scroll-area-thumb-height",
    before: "--scroll-area-overflow-y-start",
    after: "--scroll-area-overflow-y-end",
    progress: "--scroll-area-progress-y",
  },
} as const;

/**
 * The root's variables change on every frame of a scroll. They are registered
 * as not inherited, so a scroll restyles only the root and never the content;
 * an element that reads one takes it from the root with `inherit`.
 */
export const SCROLL_AREA_FRAME_VARIABLES = AXES.flatMap((axis) => [
  NAMES[axis].before,
  NAMES[axis].after,
  NAMES[axis].progress,
]);

const registered = /* @__PURE__ */ new Set<string>();

function registerUninherited(view: Window): void {
  const css = (view as Window & { CSS?: typeof CSS }).CSS;
  if (css === undefined || typeof css.registerProperty !== "function") {
    return;
  }
  for (const name of SCROLL_AREA_FRAME_VARIABLES) {
    if (registered.has(name)) {
      continue;
    }
    registered.add(name);
    try {
      css.registerProperty({ name, syntax: "*", inherits: false });
    } catch {
      // The page registered it first, and its registration stands.
    }
  }
}

type Flag = {
  [Key in keyof ScrollAreaViewModel]: ScrollAreaViewModel[Key] extends boolean ? Key : never;
}[keyof ScrollAreaViewModel];

const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "summary",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function isRtl(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  return view !== null && view.getComputedStyle(el).direction === "rtl";
}

function isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "submit", "reset", "image", "color", "file"].includes(target.type);
  }
  return (target as HTMLElement).isContentEditable === true;
}

/**
 * Whether a scroller between `target` and the viewport can still scroll toward
 * its start, so it takes an upward wheel, key or swipe and the viewport stays
 * where it is, still stuck to its end.
 */
function scrollsInside(target: EventTarget | null, viewport: HTMLElement): boolean {
  for (let el = target instanceof Element ? target : null; el !== null && el !== viewport; el = el.parentElement) {
    if (el.scrollTop <= 0 || el.scrollHeight <= el.clientHeight) {
      continue;
    }
    const overflowY = el.ownerDocument.defaultView?.getComputedStyle(el).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") {
      return true;
    }
  }
  return false;
}

function on<K extends keyof HTMLElementEventMap>(
  el: HTMLElement,
  type: K,
  listener: (event: HTMLElementEventMap[K]) => void,
  options?: AddEventListenerOptions,
): () => void {
  el.addEventListener(type, listener, options);
  return () => el.removeEventListener(type, listener, options);
}

/** How much larger an element shows on screen than in layout, from a scaled ancestor. */
function scaleOf(el: HTMLElement, axis: ScrollAxis): number {
  const rect = el.getBoundingClientRect();
  const layout = axis === "y" ? el.offsetHeight : el.offsetWidth;
  const screen = axis === "y" ? rect.height : rect.width;
  return layout > 0 && screen > 0 ? screen / layout : 1;
}

/** Where a pointer is along a scrollbar's track: from the start of its content box, in the axis's direction. */
function trackPoint(el: HTMLElement, axis: ScrollAxis, event: { clientX: number; clientY: number }): number {
  const rect = el.getBoundingClientRect();
  const style = el.ownerDocument.defaultView!.getComputedStyle(el);
  const px = (value: string): number => Number.parseFloat(value) || 0;
  const scale = scaleOf(el, axis);
  if (axis === "y") {
    return (event.clientY - rect.top) / scale - px(style.borderTopWidth) - px(style.paddingTop);
  }
  if (style.direction === "rtl") {
    return (rect.right - event.clientX) / scale - px(style.borderRightWidth) - px(style.paddingRight);
  }
  return (event.clientX - rect.left) / scale - px(style.borderLeftWidth) - px(style.paddingLeft);
}

/** A resize observer from the element's own window, or one that observes nothing where there is none, like jsdom. */
function observeResize(el: Element, callback: ResizeObserverCallback): Pick<ResizeObserver, "observe" | "disconnect"> {
  const Observer = (el.ownerDocument.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)
    ?.ResizeObserver;
  return Observer === undefined ? { observe: () => {}, disconnect: () => {} } : new Observer(callback);
}

/** A press the scrollbars follow: the main button of a mouse or pen, or a finger. */
function isMainPress(event: PointerEvent): boolean {
  return event.button === 0 && !event.defaultPrevented && (event.isPrimary || event.pointerType === "mouse");
}

/**
 * Follows one pointer from its press until it lifts: moves once per frame,
 * Escape when `escape` is set, and the end. Returns the function that stops it
 * without an end.
 */
function followPointer(
  el: HTMLElement,
  down: PointerEvent,
  handlers: {
    readonly onMove: (event: PointerEvent) => void;
    readonly onEnd: (escaped: boolean) => void;
    readonly escape?: boolean;
  },
): () => void {
  const doc = el.ownerDocument;
  const view = doc.defaultView ?? window;
  let frame = 0;
  let pending: PointerEvent | undefined;
  const flush = (): void => {
    frame = 0;
    if (pending !== undefined) {
      const event = pending;
      pending = undefined;
      handlers.onMove(event);
    }
  };
  const ours = (event: PointerEvent): boolean => event.pointerId === down.pointerId;
  const move = (event: PointerEvent): void => {
    if (!ours(event)) {
      return;
    }
    pending = event;
    frame ||= view.requestAnimationFrame(flush);
  };
  const up = (event: PointerEvent): void => {
    if (ours(event)) {
      end(false);
    }
  };
  const key = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    end(true);
  };
  const stop = (): void => {
    if (frame !== 0) {
      view.cancelAnimationFrame(frame);
    }
    frame = 0;
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", up);
    doc.removeEventListener("pointercancel", up);
    doc.removeEventListener("keydown", key, true);
    try {
      if (el.hasPointerCapture?.(down.pointerId) === true) {
        el.releasePointerCapture(down.pointerId);
      }
    } catch {
      // The pointer is already gone.
    }
  };
  const end = (escaped: boolean): void => {
    if (!escaped) {
      flush();
    }
    stop();
    handlers.onEnd(escaped);
  };
  try {
    el.setPointerCapture?.(down.pointerId);
  } catch {
    // A synthetic press has no active pointer to capture.
  }
  doc.addEventListener("pointermove", move);
  doc.addEventListener("pointerup", up);
  doc.addEventListener("pointercancel", up);
  if (handlers.escape === true) {
    doc.addEventListener("keydown", key, true);
  }
  return stop;
}

/** Runs `step` now, then every `interval` ms after `delay` ms, until stopped or `step` returns false. */
function repeatWhileHeld(view: Window, step: () => boolean, delay = 400, interval = 60): () => void {
  let timer = 0;
  const tick = (wait: number): void => {
    timer = view.setTimeout(() => {
      if (step()) {
        tick(interval);
      }
    }, wait);
  };
  if (step()) {
    tick(delay);
  }
  return () => view.clearTimeout(timer);
}

/** The engine one scroll area owns: what the primitive's parts bind to. */
export type ScrollAreaView = ReturnType<typeof createScrollAreaView>;

export function createScrollAreaView(store: Store) {
  let root: HTMLElement | undefined;
  let viewport: HTMLElement | undefined;
  /** The viewport's own window, for frames and timers, like in an iframe. */
  const host = (): Window => viewport?.ownerDocument.defaultView ?? window;
  const scrollbars = new Set<{ readonly el: HTMLElement; readonly axis: ScrollAxis }>();
  const thumbs = new Map<ScrollAxis, HTMLElement>();
  /** Track lengths and thicknesses, from the scrollbars' resize observers. */
  const track = { x: 0, y: 0 };
  const thickness = { x: 0, y: 0 };
  let rtl = false;

  const metrics: Record<ScrollAxis, AxisMetrics> = {
    x: { position: 0, client: 0, scroll: 0 },
    y: { position: 0, client: 0, scroll: 0 },
  };
  const previous = { x: Number.NaN, y: Number.NaN };
  /** The last value written per element and variable, so unchanged ones are not written again. */
  const written = new WeakMap<HTMLElement, Record<string, number>>();

  let frame = 0;
  /** Where sticking to the end last scrolled the viewport, to tell its own scroll events apart. */
  let stuckTo = Number.NaN;
  /** Whether a finger or a button is down in the viewport, when growth must not move the content. */
  let touchY: number | null = null;
  let pressed = false;
  let easing = 0;
  const scrollEnds = { x: 0, y: 0 };
  const lastScroll = { x: 0, y: 0 };
  const hideTimers = { x: 0, y: 0 };
  /** The drag or track press being followed, and how to stop it. */
  let gesture: { readonly holder: HTMLElement; readonly stop: () => void } | undefined;

  function measure(): void {
    const el = viewport!;
    metrics.y.position = el.scrollTop;
    metrics.y.client = el.clientHeight;
    metrics.y.scroll = el.scrollHeight;
    // Right to left, scrollLeft runs from 0 down to minus the maximum. A sign
    // that disagrees with what is known asks the style again.
    const left = el.scrollLeft;
    if (left !== 0 && left < 0 !== rtl) {
      rtl = isRtl(el);
    }
    metrics.x.position = rtl ? -left : left;
    metrics.x.client = el.clientWidth;
    metrics.x.scroll = el.scrollWidth;
  }

  function write(el: HTMLElement, property: string, value: number, unit = "px"): void {
    let values = written.get(el);
    if (values === undefined) {
      values = {};
      written.set(el, values);
    }
    const rounded = Math.round(value * 100) / 100;
    if (values[property] === rounded) {
      return;
    }
    values[property] = rounded;
    el.style.setProperty(property, String(rounded) + unit);
  }

  function setFlag(key: Flag, value: boolean): void {
    if (store.get()[key] !== value) {
      store.set({ [key]: value } as Partial<ScrollAreaViewModel>);
    }
  }

  /** Measures, then writes, so a frame never reads layout after a write. */
  function update(resized = false): void {
    frame = 0;
    if (viewport === undefined) {
      return;
    }
    measure();
    if (resized) {
      follow();
    }
    const state = store.get();
    let patch: Partial<ScrollAreaViewModel> | undefined;
    const set = <Key extends keyof ScrollAreaViewModel>(key: Key, value: ScrollAreaViewModel[Key]): void => {
      if (state[key] !== value) {
        (patch ??= {})[key] = value;
      }
    };
    for (const axis of AXES) {
      const axisMetrics = metrics[axis];
      const name = NAMES[axis];
      const delta = Number.isNaN(previous[axis]) ? 0 : axisMetrics.position - previous[axis];
      previous[axis] = axisMetrics.position;
      const edges = edgesOf(axisMetrics);
      set(name.overflow, overflows(axisMetrics));
      set(name.atStart, edges.atStart);
      set(name.atEnd, edges.atEnd);
      if (root !== undefined) {
        write(root, name.before, edges.before);
        write(root, name.after, edges.after);
        write(root, name.progress, edges.progress, "");
      }
      writeThumb(axis);
      if (delta === 0) {
        continue;
      }
      // Keeping the end in view is not the user scrolling: streaming must not flash the scrollbars.
      const ownScroll = axis === "y" && Math.abs(axisMetrics.position - stuckTo) < EDGE_TOLERANCE;
      if (!ownScroll) {
        lastScroll[axis] = performance.now();
        set(name.scrolling, true);
        scrollEnds[axis] ||= host().setTimeout(() => endScroll(axis), SCROLL_END_DELAY);
      }
      if (axis === "y" && state.stickToEnd) {
        set("sticking", followsEnd(state.sticking, { delta, after: edges.after }));
      }
    }
    writeCorner(patch?.overflowX ?? state.overflowX, patch?.overflowY ?? state.overflowY);
    if (patch !== undefined) {
      store.set(patch);
    }
    if (patch !== undefined || resized) {
      refreshVisibility();
    }
  }

  function writeThumb(axis: ScrollAxis): void {
    const geometry = thumbGeometry(metrics[axis], track[axis]);
    for (const scrollbar of scrollbars) {
      if (scrollbar.axis !== axis) {
        continue;
      }
      write(scrollbar.el, NAMES[axis].thumbSize, geometry.size);
      // Right to left, the horizontal thumb starts at the right and moves left.
      write(scrollbar.el, "--scroll-area-thumb-offset", axis === "x" && rtl ? -geometry.offset : geometry.offset);
    }
  }

  /** Scrollbars stop short of the corner only while both show. */
  function writeCorner(overflowX: boolean, overflowY: boolean): void {
    if (root === undefined) {
      return;
    }
    const state = store.get();
    const both = overflowX && overflowY && state.scrollbarsX > 0 && state.scrollbarsY > 0;
    write(root, "--scroll-area-corner-width", both ? thickness.y : 0);
    write(root, "--scroll-area-corner-height", both ? thickness.x : 0);
  }

  function schedule(): void {
    if (frame !== 0 || viewport === undefined) {
      return;
    }
    frame = host().requestAnimationFrame(() => update());
  }

  /** A scroll ends once scroll events stop for a moment. One timer per axis, armed again only when it fires early. */
  function endScroll(axis: ScrollAxis): void {
    const elapsed = performance.now() - lastScroll[axis];
    if (elapsed < SCROLL_END_DELAY) {
      scrollEnds[axis] = host().setTimeout(() => endScroll(axis), SCROLL_END_DELAY - elapsed);
      return;
    }
    scrollEnds[axis] = 0;
    setFlag(NAMES[axis].scrolling, false);
    refreshVisibility();
  }

  /** Shows a scrollbar at once, and hides it after the delay once nothing asks for it. */
  function refreshVisibility(): void {
    const state = store.get();
    for (const axis of AXES) {
      const name = NAMES[axis];
      const shown = scrollbarShown(state.type, {
        overflow: state[name.overflow],
        hovering: state.hovering,
        scrolling: state[name.scrolling],
        dragging: state.dragging === axis,
      });
      if (shown) {
        host().clearTimeout(hideTimers[axis]);
        hideTimers[axis] = 0;
        setFlag(name.visible, true);
        continue;
      }
      if (!state[name.visible] || hideTimers[axis] !== 0) {
        continue;
      }
      const delay = state.type === "scroll" || state.type === "hover" ? state.scrollHideDelay : 0;
      if (delay <= 0) {
        setFlag(name.visible, false);
      } else {
        hideTimers[axis] = host().setTimeout(() => {
          hideTimers[axis] = 0;
          setFlag(name.visible, false);
          refreshVisibility();
        }, delay);
      }
    }
  }

  /**
   * While sticking to the end, growth keeps the end in view. Not while a finger
   * or a button is down or the thumb is held, so selecting text or a touch
   * scroll is not pulled away, and not while already easing there.
   */
  function follow(): void {
    const state = store.get();
    if (!state.stickToEnd || !state.sticking || state.dragging !== null || pressed || touchY !== null || easing !== 0) {
      return;
    }
    const max = maxScroll(metrics.y);
    if (max - metrics.y.position < EDGE_TOLERANCE) {
      return;
    }
    stuckTo = max;
    viewport!.scrollTo({ top: max, behavior: "instant" });
    metrics.y.position = viewport!.scrollTop;
  }

  /** Scrolls the viewport itself, never its ancestors, so the page stays put. */
  function scrollTo(axis: ScrollAxis, position: number, behavior: ScrollBehavior = "instant"): void {
    if (viewport === undefined) {
      return;
    }
    if (axis === "y") {
      viewport.scrollTo({ top: position, behavior });
    } else {
      viewport.scrollTo({ left: rtl ? -position : position, behavior });
    }
  }

  /** Input that scrolls toward the start lets go of the end before the scroll lands, so growth in the same frame cannot pull the view back. */
  function release(): void {
    stopEasing();
    if (store.get().sticking && metrics.y.position > 0) {
      store.set({ sticking: false });
    }
  }

  function stopEasing(): void {
    if (easing === 0) {
      return;
    }
    host().cancelAnimationFrame(easing);
    easing = 0;
  }

  /** Eases toward the end, reading it every frame, since the content may still be growing. */
  function easeToEnd(): void {
    const step = (): void => {
      easing = 0;
      if (viewport === undefined) {
        return;
      }
      measure();
      const gap = maxScroll(metrics.y) - metrics.y.position;
      if (gap < EDGE_TOLERANCE) {
        update();
        return;
      }
      scrollTo("y", metrics.y.position + Math.max(1, gap * 0.2));
      easing = host().requestAnimationFrame(step);
    };
    easing = host().requestAnimationFrame(step);
  }

  function scrollToEdge(edge: "start" | "end", options: ScrollAreaScrollOptions = {}): void {
    if (viewport === undefined) {
      return;
    }
    const axis = mainAxis(store.get());
    // At scrollLeft 0 the sign cannot show a turned page, so a horizontal call reads the direction.
    if (axis === "x") {
      rtl = isRtl(viewport);
    }
    measure();
    const smooth = (options.behavior ?? "smooth") === "smooth" && !prefersReducedMotion(viewport.ownerDocument);
    stopEasing();
    if (edge === "end" && axis === "y" && store.get().stickToEnd) {
      setFlag("sticking", true);
    }
    if (edge === "end" && axis === "y" && smooth) {
      easeToEnd();
      return;
    }
    scrollTo(axis, edge === "start" ? 0 : maxScroll(metrics[axis]), smooth ? "smooth" : "instant");
  }

  /** Keeps a viewport that scrolls and holds nothing focusable in the tab order, unless the host set a tabindex. */
  function bindTabStop(el: HTMLElement): { check(): void; stop(): void } {
    const authored = el.hasAttribute("tabindex") && !ownTabStops.has(el);
    let holds = el.querySelector(FOCUSABLE) !== null;
    const check = (): void => {
      if (authored) {
        return;
      }
      const state = store.get();
      const wanted = (state.overflowX || state.overflowY) && !holds;
      if (wanted === ownTabStops.has(el)) {
        return;
      }
      if (wanted) {
        el.setAttribute("tabindex", "0");
        ownTabStops.add(el);
      } else {
        el.removeAttribute("tabindex");
        ownTabStops.delete(el);
      }
    };
    check();
    const observer = new MutationObserver(() => {
      const next = el.querySelector(FOCUSABLE) !== null;
      if (next !== holds) {
        holds = next;
        check();
      }
    });
    observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "tabindex", "disabled", "contenteditable"] });
    return { check, stop: () => observer.disconnect() };
  }

  function bindViewport(el: HTMLElement): () => void {
    viewport = el;
    const view = el.ownerDocument.defaultView ?? window;
    // The first measure waits for the observer's first call, once the frame
    // has laid the viewport out.
    let counted = false;
    // Keeps the end in view at once, before the frame paints, and leaves the
    // writes to the next frame: writing sizes here would resize the observed
    // scrollbars again.
    const resize = observeResize(el, () => {
      rtl = isRtl(el);
      if (!counted && viewport === el) {
        counted = true;
        update(true);
        store.set({ counted: true });
      }
      measure();
      follow();
      schedule();
    });
    // Content growing inside the viewport resizes its children, not the viewport.
    const observeChildren = (): void => {
      resize.observe(el);
      for (const child of Array.from(el.children)) {
        resize.observe(child);
      }
    };
    observeChildren();
    const children = new MutationObserver(() => {
      observeChildren();
      update(true);
    });
    children.observe(el, { childList: true });

    const tabStop = bindTabStop(el);
    const scrollable = (): boolean => store.get().overflowX || store.get().overflowY;
    let wasScrollable = scrollable();
    const unsubscribe = store.subscribe(() => {
      if (scrollable() !== wasScrollable) {
        wasScrollable = scrollable();
        tabStop.check();
      }
    });

    const lift = (): void => {
      pressed = false;
      view.removeEventListener("pointerup", lift, true);
      view.removeEventListener("pointercancel", lift, true);
      update(true);
    };
    const endTouch = (): void => {
      touchY = null;
      update(true);
    };

    const cleanups = [
      () => resize.disconnect(),
      () => children.disconnect(),
      tabStop.stop,
      unsubscribe,
      on(el, "scroll", schedule, { passive: true }),
      on(
        el,
        "wheel",
        (event) => {
          if (event.deltaY >= 0) {
            stopEasing();
          } else if (!scrollsInside(event.target, el)) {
            release();
          }
        },
        { passive: true },
      ),
      on(el, "keydown", (event) => {
        // A widget inside, like a listbox, used the key, or a scroller inside moves for it.
        if (event.defaultPrevented || !scrollsTowardStart(event.key, event.shiftKey, isEditing(event.target))) {
          return;
        }
        if (!scrollsInside(event.target, el)) {
          release();
        }
      }),
      on(el, "touchstart", (event) => (touchY = event.touches[0]?.clientY ?? null), { passive: true }),
      on(
        el,
        "touchmove",
        (event) => {
          const y = event.touches[0]?.clientY;
          if (y === undefined) {
            return;
          }
          // A finger moving down scrolls the content toward its start, unless a scroller inside takes it.
          if (touchY !== null && y > touchY && !scrollsInside(event.target, el)) {
            release();
          }
          touchY = y;
        },
        { passive: true },
      ),
      on(el, "touchend", endTouch, { passive: true }),
      on(el, "touchcancel", endTouch, { passive: true }),
      on(el, "pointerdown", (event) => {
        if (event.pointerType === "touch" || event.button !== 0) {
          return;
        }
        pressed = true;
        stopEasing();
        view.addEventListener("pointerup", lift, true);
        view.addEventListener("pointercancel", lift, true);
      }),
    ];
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
      view.removeEventListener("pointerup", lift, true);
      view.removeEventListener("pointercancel", lift, true);
      if (frame !== 0) {
        view.cancelAnimationFrame(frame);
      }
      frame = 0;
      stopEasing();
      for (const axis of AXES) {
        view.clearTimeout(scrollEnds[axis]);
        view.clearTimeout(hideTimers[axis]);
        scrollEnds[axis] = 0;
        hideTimers[axis] = 0;
      }
      if (viewport === el) {
        viewport = undefined;
      }
    };
  }

  function bindRoot(el: HTMLElement): () => void {
    registerUninherited(el.ownerDocument.defaultView ?? window);
    root = el;
    // The pointer may already be over it when it mounts.
    queueMicrotask(() => {
      if (root === el && el.isConnected && el.matches(":hover")) {
        setFlag("hovering", true);
        refreshVisibility();
      }
    });
    const hover = (hovering: boolean) => (event: PointerEvent): void => {
      if (event.pointerType === "touch") {
        return;
      }
      setFlag("hovering", hovering);
      refreshVisibility();
    };
    const cleanups = [on(el, "pointerenter", hover(true)), on(el, "pointerleave", hover(false))];
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
      if (root === el) {
        root = undefined;
      }
    };
  }

  function setDragging(dragging: ScrollAxis | null): void {
    store.set({ dragging });
    refreshVisibility();
  }

  function endGesture(el: HTMLElement): void {
    if (gesture?.holder !== el) {
      return;
    }
    const { stop } = gesture;
    gesture = undefined;
    stop();
  }

  /**
   * The thumb moves as far as the pointer does. Scroll snapping would round
   * every step to a snap point, so it is off until the pointer lifts. Escape
   * puts the content back where the drag started.
   */
  function drag(el: HTMLElement, down: PointerEvent, axis: ScrollAxis, start: number): void {
    const from = axis === "y" ? down.clientY : down.clientX;
    const scale = scaleOf(el, axis);
    const target = viewport!;
    const savedSnap = target.style.scrollSnapType;
    target.style.scrollSnapType = "none";
    stopEasing();
    setDragging(axis);
    const finish = (): void => {
      target.style.scrollSnapType = savedSnap;
      setDragging(null);
    };
    const stop = followPointer(el, down, {
      escape: true,
      onMove: (event) => {
        const distance = ((axis === "y" ? event.clientY : event.clientX) - from) / scale;
        const delta = axis === "x" && rtl ? -distance : distance;
        scrollTo(axis, draggedPosition(start, delta, metrics[axis], track[axis]));
      },
      onEnd: (escaped) => {
        gesture = undefined;
        if (escaped) {
          scrollTo(axis, start);
        }
        finish();
      },
    });
    gesture = {
      holder: el,
      stop: () => {
        stop();
        finish();
      },
    };
  }

  /**
   * A scrollbar sits over the viewport, not inside it, so a wheel over it would
   * scroll the page. It scrolls the viewport instead, as far as it would over
   * the content, and lets the page scroll once the viewport cannot.
   */
  function forwardWheel(event: WheelEvent): void {
    if (viewport === undefined || event.ctrlKey) {
      return;
    }
    if (event.deltaX !== 0) {
      rtl = isRtl(viewport);
    }
    measure();
    const dx = wheelPixels(event.deltaX, event.deltaMode, LINE_HEIGHT, metrics.x.client);
    const dy = wheelPixels(event.deltaY, event.deltaMode, LINE_HEIGHT, metrics.y.client);
    const canScroll = (delta: number, axis: ScrollAxis): boolean => {
      const toward = axis === "x" && rtl ? -delta : delta;
      if (toward < 0) {
        return metrics[axis].position > 0;
      }
      return toward > 0 && maxScroll(metrics[axis]) - metrics[axis].position >= EDGE_TOLERANCE;
    };
    if (!canScroll(dx, "x") && !canScroll(dy, "y")) {
      return;
    }
    event.preventDefault();
    if (dy < 0) {
      release();
    } else {
      stopEasing();
    }
    viewport.scrollBy({ left: dx, top: dy, behavior: "instant" });
  }

  /**
   * A press on the track pages toward the pointer and keeps paging while held,
   * until the thumb reaches the pointer. With Alt it jumps there and drags.
   */
  function pressTrack(event: PointerEvent, el: HTMLElement, axis: ScrollAxis): void {
    if (viewport === undefined || gesture !== undefined || !isMainPress(event)) {
      return;
    }
    event.preventDefault();
    if (axis === "x") {
      rtl = isRtl(viewport);
    }
    measure();
    let point = trackPoint(el, axis, event);
    if (event.altKey) {
      const position = positionAt(point, metrics[axis], track[axis]);
      scrollTo(axis, position);
      const thumb = thumbs.get(axis);
      if (thumb !== undefined) {
        drag(thumb, event, axis, position);
      }
      return;
    }
    const direction = pageDirection(point, thumbGeometry(metrics[axis], track[axis]));
    if (direction === 0) {
      return;
    }
    if (axis === "y" && direction < 0) {
      release();
    }
    const page = pageLength(metrics[axis].client);
    const max = maxScroll(metrics[axis]);
    let target = metrics[axis].position;
    const stopRepeat = repeatWhileHeld(host(), () => {
      const thumb = thumbGeometry({ ...metrics[axis], position: target }, track[axis]);
      if (pageDirection(point, thumb) !== direction) {
        return false;
      }
      target = Math.min(Math.max(target + direction * page, 0), max);
      // Pages follow the viewport's own `scroll-behavior`, like native ones.
      scrollTo(axis, target, "auto");
      return target > 0 && target < max;
    });
    const stop = followPointer(el, event, {
      onMove: (move) => {
        point = trackPoint(el, axis, move);
      },
      onEnd: () => {
        gesture = undefined;
        stopRepeat();
      },
    });
    gesture = {
      holder: el,
      stop: () => {
        stop();
        stopRepeat();
      },
    };
  }

  function countScrollbars(): void {
    let x = 0;
    let y = 0;
    for (const part of scrollbars) {
      if (part.axis === "x") {
        x++;
      } else {
        y++;
      }
    }
    store.set({ scrollbarsX: x, scrollbarsY: y });
  }

  function bindScrollbar(el: HTMLElement, axis: ScrollAxis): () => void {
    const part = { el, axis };
    scrollbars.add(part);
    queueMicrotask(countScrollbars);
    const resize = observeResize(el, ([entry]) => {
      if (entry === undefined) {
        return;
      }
      const box = entry.borderBoxSize?.[0];
      const length = axis === "y" ? entry.contentRect.height : entry.contentRect.width;
      const appeared = track[axis] === 0 && length > 0;
      track[axis] = length;
      thickness[axis] = (axis === "y" ? box?.inlineSize : box?.blockSize) ?? 0;
      // A track that just got its length sizes its thumb now, after layout and
      // before paint, so the first frame that shows the thumb has its size.
      if (appeared && viewport !== undefined) {
        measure();
        writeThumb(axis);
      }
      schedule();
    });
    resize.observe(el);
    schedule();
    const cleanups = [
      () => resize.disconnect(),
      on(el, "wheel", forwardWheel, { passive: false }),
      // Pressing a scrollbar never moves focus, like a native one.
      on(el, "mousedown", (event) => event.preventDefault()),
      on(el, "pointerdown", (event) => pressTrack(event, el, axis)),
    ];
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
      endGesture(el);
      scrollbars.delete(part);
      countScrollbars();
      for (const property in written.get(el)) {
        el.style.removeProperty(property);
      }
      written.delete(el);
    };
  }

  function bindThumb(el: HTMLElement, axis: ScrollAxis): () => void {
    thumbs.set(axis, el);
    const off = on(el, "pointerdown", (event) => {
      if (viewport === undefined || gesture !== undefined || !isMainPress(event)) {
        return;
      }
      // The track's own press handler would page.
      event.stopPropagation();
      event.preventDefault();
      if (axis === "x") {
        rtl = isRtl(viewport);
      }
      measure();
      drag(el, event, axis, metrics[axis].position);
    });
    return () => {
      off();
      endGesture(el);
      if (thumbs.get(axis) === el) {
        thumbs.delete(axis);
      }
    };
  }

  return {
    bindRoot,
    bindViewport,
    bindScrollbar,
    bindThumb,
    scrollToEdge,
    /**
     * Whether the view is at an edge now. The store catches up a frame after a
     * scroll, so a scroll handler reading it would get where the view was.
     * Undefined without a viewport, like on the server.
     */
    isAt(edge: "start" | "end"): boolean | undefined {
      if (viewport?.isConnected !== true) {
        return undefined;
      }
      measure();
      const axis = mainAxis({ overflowX: overflows(metrics.x), overflowY: overflows(metrics.y) });
      const edges = edgesOf(metrics[axis]);
      return edge === "start" ? edges.atStart : edges.atEnd;
    },
    /** Moves focus to the viewport, programmatically focusable for as long as it holds focus when it is no tab stop. */
    focusViewport(): void {
      const el = viewport;
      if (el === undefined) {
        return;
      }
      if (!el.hasAttribute("tabindex")) {
        el.setAttribute("tabindex", "-1");
        el.addEventListener(
          "blur",
          () => {
            if (el.getAttribute("tabindex") === "-1") {
              el.removeAttribute("tabindex");
            }
          },
          { once: true },
        );
      }
      el.focus({ preventScroll: true });
    },
    /** Applies changed options, like stickToEnd or type. */
    refresh(): void {
      if (viewport?.isConnected === true) {
        update(true);
      }
      refreshVisibility();
    },
  };
}
