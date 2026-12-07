// Tells when an element moves on the screen without a scroll or a resize: a
// sibling that grows above it, or a style that puts it elsewhere.
//
// No event reports that, so an IntersectionObserver is given a root shrunk to
// exactly where the element is. Any move takes part of the element out of that
// rectangle, and the observer reports it. There is no timer and no per-frame
// read: a page that does not move costs nothing.
//
// Internal module: not a public subpath.

import type { Rect } from "./positioning";

/** One report per percent of the element, so a move of a pixel or two counts. */
const THRESHOLDS = Array.from({ length: 101 }, (_, index) => index / 100);

export interface MoveWatch {
  /** Watches `element`, seen at `rect`. Cheap when neither has changed. */
  watch(element: Element | undefined, rect: Rect | undefined): void;
  stop(): void;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Runs `onMove` when the watched element leaves the rectangle it was seen at. */
export function createMoveWatch(doc: Document, onMove: () => void): MoveWatch {
  const view = doc.defaultView as (Window & { IntersectionObserver?: typeof IntersectionObserver }) | null;
  const Observer = view?.IntersectionObserver;
  let observer: IntersectionObserver | undefined;
  let watched: Element | undefined;
  let seen: Rect | undefined;

  const stop = (): void => {
    observer?.disconnect();
    observer = undefined;
    watched = undefined;
    seen = undefined;
  };

  return {
    watch(element, rect) {
      if (element === undefined || rect === undefined || typeof Observer !== "function") {
        stop();
        return;
      }
      if (element === watched && seen !== undefined && sameRect(rect, seen)) {
        return;
      }
      stop();
      watched = element;
      const at: Rect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      seen = at;
      const root = doc.documentElement;
      const inset = (value: number): string => `${-Math.floor(value)}px`;
      let first = true;
      observer = new Observer(
        (entries) => {
          const entry = entries[entries.length - 1];
          // The first report only says where the element is. It counts as a move
          // when the element left between being measured and being watched.
          const moved = !first || (entry !== undefined && !sameRect(entry.boundingClientRect, at));
          first = false;
          if (moved) {
            onMove();
          }
        },
        {
          // The document as the root, so the margin also holds inside a frame.
          root: doc,
          rootMargin: [
            at.y,
            root.clientWidth - at.x - at.width,
            root.clientHeight - at.y - at.height,
            at.x,
          ]
            .map(inset)
            .join(" "),
          threshold: THRESHOLDS,
        },
      );
      observer.observe(element);
    },
    stop,
  };
}
