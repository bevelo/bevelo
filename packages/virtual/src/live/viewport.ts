// Viewport observation is the small DOM-binding half of windowing: listen to a
// scroller, batch its scroll events into frames, notice box resizes, and report
// plain numbers. The consumer decides what those numbers mean; no component
// state or DOM tree is owned here.
//
// @experimental — may change in any minor release.

import type { Scheduler } from "@bevelo/runtime";

/** Plain measurements read from a scroller along both axes. */
export interface ViewportFacts {
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly scrollLeft: number;
  readonly viewportWidth: number;
}

export interface ViewportObserverOptions {
  readonly scheduler: Scheduler;
  readonly onViewport: (facts: ViewportFacts) => void;
}

/**
 * Observes a vertical scroller and reports its plain measurements.
 *
 * Scroll notifications are frame-batched because momentum scrolling emits a
 * burst; resize notifications are immediate because layout already changed. No
 * measurement is emitted synchronously: the caller still decides when the first
 * commit is measured, while ResizeObserver may deliver its own initial callback.
 */
export function observeViewport(
  element: HTMLElement,
  options: ViewportObserverOptions,
): () => void {
  let frame: number | undefined;
  let active = true;

  const report = (): void => {
    if (!active) return;
    options.onViewport({
      scrollTop: element.scrollTop,
      viewportHeight: element.clientHeight,
      scrollLeft: element.scrollLeft,
      viewportWidth: element.clientWidth,
    });
  };

  const onScroll = (): void => {
    if (frame !== undefined) return;
    frame = options.scheduler.request(() => {
      frame = undefined;
      report();
    });
  };

  element.addEventListener("scroll", onScroll, { passive: true });

  const Observer = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
  const observer = Observer === undefined
    ? undefined
    : new Observer(() => {
        report();
      });
  observer?.observe(element);

  return () => {
    active = false;
    element.removeEventListener("scroll", onScroll);
    observer?.disconnect();
    if (frame !== undefined) {
      options.scheduler.cancel(frame);
      frame = undefined;
    }
  };
}
