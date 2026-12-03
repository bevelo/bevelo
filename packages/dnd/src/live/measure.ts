// Element boxes as plain data, measured once or kept fresh while elements resize or the
// page scrolls. Owns listeners and nothing else, so a host can fake or assert it.
//
// @experimental — may change in any minor release.

import type { Rect } from "@bevelo/runtime/geometry";

/** A DOM element plus the identity a host knows it by. */
export interface MeasuredSource {
  readonly id: string;
  readonly element: Element;
}

/** One measured element: its id and its viewport box. */
export interface MeasuredRect {
  readonly id: string;
  readonly rect: Rect;
}

/**
 * Measures elements into plain rects. A DOMRect is a live object with mutation methods, so it
 * is copied: a transform applied after measuring cannot change a rect a host still holds.
 */
export function measureRects(elements: Iterable<MeasuredSource>): readonly MeasuredRect[] {
  const measured: MeasuredRect[] = [];
  for (const source of elements) {
    const { x, y, width, height } = source.element.getBoundingClientRect();
    measured.push({ id: source.id, rect: { x, y, width, height } });
  }
  return measured;
}

/**
 * Reports fresh measurements whenever an element resizes or the page scrolls.
 *
 * Returns the unsubscribe; calling it twice is safe. The initial measurement is not reported
 * here (measure once with measureRects before listening), because a synchronous first call
 * would arrive before the caller had stored the disposer.
 *
 * Scroll is listened to in the capture phase on window: a scrollable ancestor does not bubble
 * its scroll event, and one listener sees every container. ResizeObserver is read at call
 * time and skipped when absent (jsdom, SSR).
 */
export function observeRects(
  elements: Iterable<MeasuredSource>,
  onChange: (items: readonly MeasuredRect[]) => void,
): () => void {
  const sources = [...elements];
  let disposed = false;
  const report = (): void => {
    if (!disposed) onChange(measureRects(sources));
  };
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(report);
  for (const source of sources) observer?.observe(source.element);
  const view = sources[0]?.element.ownerDocument.defaultView ?? (typeof window === "undefined" ? undefined : window);
  view?.addEventListener("scroll", report, { capture: true, passive: true });
  view?.addEventListener("resize", report, { passive: true });
  return (): void => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    // The capture flag has to match the one used to add, or the listener leaks.
    view?.removeEventListener("scroll", report, { capture: true });
    view?.removeEventListener("resize", report);
  };
}
