// Where a timeline's events sit: the index, the ends and, in a feed, the
// numbers a screen reader reads out.
//
// The marks follow document order, not the order a view rendered in: a host may
// move an event — a list sorted newest first, or events gathered into a wrapper
// — without rendering the list again. A MutationObserver re-reads the order, and
// this binding is the only writer of those attributes, so a later render never
// fights the patch.
//
// @stable — follows semver.

const ITEM_SELECTOR = '[data-slot="timeline-item"]';

export interface TimelinePositionsOptions {
  /** Whether the events are a feed, whose articles carry their position. */
  readonly feed?: () => boolean;
}

export interface TimelinePositions {
  /** Re-reads the events in document order and writes their marks. */
  refresh(): void;
  /** Stops observing and removes what it wrote. */
  destroy(): void;
}

function flag(item: HTMLElement, name: string, on: boolean): void {
  if (on) {
    if (!item.hasAttribute(name)) {
      item.setAttribute(name, "");
    }
    return;
  }
  item.removeAttribute(name);
}

function holdsItem(node: Node): boolean {
  return (
    node instanceof Element && (node.matches(ITEM_SELECTOR) || node.querySelector(ITEM_SELECTOR) !== null)
  );
}

/** Keeps the event marks inside `root` true to the page's own order. */
export function createTimelinePositions(
  root: HTMLElement,
  options: TimelinePositionsOptions = {},
): TimelinePositions {
  let destroyed = false;
  let queued = false;

  const items = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];

  const refresh = (): void => {
    if (destroyed) {
      return;
    }
    const list = items();
    const feed = options.feed?.() ?? false;
    root.style.setProperty("--timeline-count", String(list.length));
    list.forEach((item, index) => {
      item.style.setProperty("--timeline-index", String(index));
      flag(item, "data-first", index === 0);
      flag(item, "data-last", index === list.length - 1);
      if (feed) {
        item.setAttribute("aria-posinset", String(index + 1));
        item.setAttribute("aria-setsize", String(list.length));
        return;
      }
      item.removeAttribute("aria-posinset");
      item.removeAttribute("aria-setsize");
    });
  };

  refresh();

  const observer =
    typeof MutationObserver === "undefined"
      ? undefined
      : new MutationObserver((records) => {
          // Only a change that carries an event matters, and one microtask
          // covers a whole batch of them.
          const moved = records.some((record) => [...record.addedNodes].some(holdsItem));
          if (!moved || queued) {
            return;
          }
          queued = true;
          queueMicrotask(() => {
            queued = false;
            refresh();
          });
        });
  observer?.observe(root, { childList: true, subtree: true });

  return {
    refresh,
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      observer?.disconnect();
      root.style.removeProperty("--timeline-count");
      for (const item of items()) {
        item.style.removeProperty("--timeline-index");
        item.removeAttribute("data-first");
        item.removeAttribute("data-last");
        item.removeAttribute("aria-posinset");
        item.removeAttribute("aria-setsize");
      }
    },
  };
}
