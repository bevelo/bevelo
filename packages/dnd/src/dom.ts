// The DOM half: measure elements, watch them for changes, move a preview, write
// an announcement. It owns listeners and nothing else — no ordering, no phase,
// no collision — so every function here is a seam a binding can fake or assert.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Rect } from "./geometry";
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
export function observeRects(
  elements: Iterable<MeasuredSource>,
  onChange: (items: readonly DragItem[]) => void,
): () => void {
  const sources = [...elements];
  let disposed = false;

  const report = (): void => {
    if (disposed) return;
    onChange(measureRects(sources));
  };

  const onScroll = (): void => report();
  const onResize = (): void => report();

  const observer =
    typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => report());
  if (observer !== undefined) {
    for (const source of sources) observer.observe(source.element);
  }

  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", onResize, { passive: true });

  return (): void => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    // The capture flag has to match the one used to add, or the listener leaks.
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("resize", onResize);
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
