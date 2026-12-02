// The DOM half: measure elements, watch them for changes, move a preview, write
// an announcement. It owns listeners and nothing else — no ordering, no phase,
// no collision — so every function here is a seam a binding can fake or assert.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { getTransformAgnosticClientRect } from "@bevelo/runtime";
import { computeAutoscroll } from "./autoscroll";
import { systemClock } from "./clock";
import type { Clock } from "./clock";
import type { Point, Rect } from "./geometry";
import type { DragItem } from "./sortable";

/** A DOM element plus the identity the session knows it by. */
export interface MeasuredSource {
  readonly id: string;
  readonly element: Element;
}

/**
 * Measures elements into the values the session takes.
 *
 * The DOMRect is copied into a plain rect because the session treats rects as
 * immutable data, and a DOMRect is a live object with mutation methods: a preview
 * transform applied after measuring would change a rect the session is still
 * colliding against.
 */
export function measureRects(elements: Iterable<MeasuredSource>): readonly DragItem[] {
  const measured: DragItem[] = [];
  for (const source of elements) {
    const rect = source.element.getBoundingClientRect();
    const value: Rect = {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
    measured.push({ id: source.id, rect: value });
  }
  return measured;
}

/** Measures layout boxes rather than painted boxes, so a row's own drag transform does not move its slot. */
export function measureLayoutRects(elements: Iterable<MeasuredSource>): readonly DragItem[] {
  const measured: DragItem[] = [];
  for (const source of elements) {
    measured.push({ id: source.id, rect: getTransformAgnosticClientRect(source.element) });
  }
  return measured;
}

/**
 * Reports fresh measurements whenever an element resizes or the page scrolls.
 *
 * Returns the unsubscribe; calling it twice is safe. The initial measurement is
 * not reported here (a binding measures once with measureRects before it starts
 * listening), because a synchronous first call would arrive before the caller
 * had stored the disposer and could not be cleaned up.
 *
 * Scroll is listened to in the capture phase on window: a scrollable ancestor
 * does not bubble its scroll event, and one listener that sees every container
 * beats attaching to each ancestor and re-attaching when the list moves.
 *
 * ResizeObserver is read from the global at call time and skipped when absent
 * (jsdom, SSR). The scroll and resize listeners still keep the measurements
 * honest there, and a host that wants resize tracking installs the polyfill
 * before calling.
 */
function observeMeasured(
  elements: Iterable<MeasuredSource>,
  measure: (elements: Iterable<MeasuredSource>) => readonly DragItem[],
  onChange: (items: readonly DragItem[]) => void,
): () => void {
  const sources = [...elements];
  let disposed = false;

  const report = (): void => {
    if (disposed) return;
    onChange(measure(sources));
  };

  const onScroll = (): void => report();
  const onResize = (): void => report();

  const observer =
    typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => report());
  if (observer !== undefined) {
    for (const source of sources) observer.observe(source.element);
  }

  const view =
    sources[0]?.element.ownerDocument.defaultView ??
    (typeof window === "undefined" ? undefined : window);
  view?.addEventListener("scroll", onScroll, { capture: true, passive: true });
  view?.addEventListener("resize", onResize, { passive: true });

  return (): void => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    // The capture flag has to match the one used to add, or the listener leaks.
    view?.removeEventListener("scroll", onScroll, { capture: true });
    view?.removeEventListener("resize", onResize);
  };
}

export function observeRects(
  elements: Iterable<MeasuredSource>,
  onChange: (items: readonly DragItem[]) => void,
): () => void {
  return observeMeasured(elements, measureRects, onChange);
}

/** observeRects over layout boxes; sortable bindings use this while transforms displace rows. */
export function observeLayoutRects(
  elements: Iterable<MeasuredSource>,
  onChange: (items: readonly DragItem[]) => void,
): () => void {
  return observeMeasured(elements, measureLayoutRects, onChange);
}


/** What the DOM autoscroll binding needs. Geometry and timing are inputs; the loop owns only scroll writes. */
export interface AutoscrollBindingOptions {
  /** The row being dragged. Its scrollable ancestors are the containers considered. */
  readonly element: HTMLElement;
  /** The latest pointer position, supplied by the adapter rather than read from events here. */
  readonly pointer: () => Point;
  readonly threshold?: number;
  readonly maxSpeed?: number;
  readonly intervalMs?: number;
  readonly clock?: Clock;
  /** Runs after this binding writes a scroll, so the adapter can re-measure immediately. */
  readonly onScroll?: () => void;
  /** Further elements whose scrollable ancestors are considered, such as the container under the pointer. */
  readonly targets?: () => Iterable<Element>;
}

/**
 * Runs edge scrolling for one active pointer drag.
 *
 * The policy stays in computeAutoscroll; this binding supplies the clock,
 * interval and element writes. It starts from the dragged row's parent chain,
 * which means the list itself is included when the host made the list the
 * scroll container, and it always considers the document scrolling element.
 */
export function startAutoscroll(options: AutoscrollBindingOptions): () => void {
  const clock = options.clock ?? systemClock;
  const intervalMs = options.intervalMs ?? 16;
  let lastAt = clock.now();
  let disposed = false;

  const policyInput = (now: number, pointer: Point) => ({
    pointer,
    now,
    lastAt,
    ...(options.threshold === undefined ? {} : { threshold: options.threshold }),
    ...(options.maxSpeed === undefined ? {} : { maxSpeed: options.maxSpeed }),
  });

  const tick = (): void => {
    if (disposed) return;
    const now = clock.now();
    if (now === lastAt) return;
    const input = policyInput(now, options.pointer());
    lastAt = now;
    let scrolled = false;

    const document = options.element.ownerDocument;
    const view = document.defaultView;
    const scroller = document.scrollingElement ?? document.documentElement;
    if (view !== null && scroller !== null) {
      const scrollableY = scroller.scrollHeight > scroller.clientHeight + 1;
      const scrollableX = scroller.scrollWidth > scroller.clientWidth + 1;
      if (scrollableY || scrollableX) {
        const step = computeAutoscroll({
          ...input,
          viewport: { x: 0, y: 0, width: view.innerWidth, height: view.innerHeight },
        });
        if (step !== undefined) {
          if (scrollableY && step.y !== 0) {
            const before = scroller.scrollTop;
            scroller.scrollTop += step.y;
            scrolled = scrolled || scroller.scrollTop !== before;
          }
          if (scrollableX && step.x !== 0) {
            const before = scroller.scrollLeft;
            scroller.scrollLeft += step.x;
            scrolled = scrolled || scroller.scrollLeft !== before;
          }
        }
      }
    }

    const scrollers = new Set<Element>();
    const starts: Element[] = [options.element, ...(options.targets?.() ?? [])];
    for (const start of starts) {
      for (let element = start.parentElement; element !== null; element = element.parentElement) {
        scrollers.add(element);
      }
      if (start !== options.element) scrollers.add(start);
    }
    for (const element of scrollers) {
      const scrollableY = isScrollableAxis(element, "y");
      const scrollableX = isScrollableAxis(element, "x");
      if (!scrollableY && !scrollableX) continue;
      const bounds = element.getBoundingClientRect();
      const step = computeAutoscroll({
        ...input,
        viewport: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      });
      if (step === undefined) continue;
      if (scrollableY && step.y !== 0) {
        const before = element.scrollTop;
        element.scrollTop += step.y;
        scrolled = scrolled || element.scrollTop !== before;
      }
      if (scrollableX && step.x !== 0) {
        const before = element.scrollLeft;
        element.scrollLeft += step.x;
        scrolled = scrolled || element.scrollLeft !== before;
      }
    }

    if (scrolled) options.onScroll?.();
  };

  const timer = setInterval(tick, intervalMs);
  return (): void => {
    if (disposed) return;
    disposed = true;
    clearInterval(timer);
  };
}

/** The CSS transform to write for a preview, already formatted. */
export interface DraggedPreviewOptions {
  readonly transform: string;
}

/** The handle a drag owns for the duration of the gesture. */
export interface DraggedPreview {
  /** Moves the preview; called on every frame the pointer moves. */
  update(transform: string): void;
  /** Puts the element back exactly as it was found; safe to call twice. */
  dispose(): void;
}

/**
 * Applies a transform to the element being dragged and restores it on dispose.
 *
 * will-change is set while the preview exists and restored with it: a transform
 * that changes every frame should stay on the compositor, but leaving
 * will-change behind promotes every row to its own layer and costs memory.
 */
export function draggedPreview(
  element: HTMLElement,
  options: DraggedPreviewOptions,
): DraggedPreview {
  const previousTransform = element.style.transform;
  const previousWillChange = element.style.willChange;
  let disposed = false;

  const apply = (transform: string): void => {
    if (disposed) return;
    element.style.transform = transform;
    element.style.willChange = "transform";
  };

  apply(options.transform);

  return {
    update: apply,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      element.style.transform = previousTransform;
      element.style.willChange = previousWillChange;
    },
  };
}

/**
 * Writes a drag announcement into an aria-live region.
 *
 * A live region ignores a write whose text did not change, but dropping several
 * rows in a row can legitimately produce the same sentence twice ("2 of 5"). A
 * trailing zero-width space makes the second write a real change without adding
 * anything a screen reader reads aloud.
 */
export function announceDrag(live: HTMLElement, message: string): void {
  const current = live.textContent ?? "";
  live.textContent = current === message ? message + "\u200B" : message;
}

function isScrollableAxis(element: Element, axis: "x" | "y"): boolean {
  const hasExtent =
    axis === "y"
      ? element.scrollHeight > element.clientHeight + 1
      : element.scrollWidth > element.clientWidth + 1;
  if (!hasExtent) return false;
  const view = element.ownerDocument.defaultView;
  if (view === null || typeof view.getComputedStyle !== "function") return true;
  const style = view.getComputedStyle(element);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  return overflow !== "hidden" && overflow !== "clip";
}
