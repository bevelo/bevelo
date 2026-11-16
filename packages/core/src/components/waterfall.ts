// A waterfall (masonry) grid: items drop into whichever column is currently
// shortest, so a column of tall cards does not leave a hole under a short one.
//
// The placement maths is a pure function, `layoutWaterfall`, and the component is
// a rendering of its result. That split is what makes the interesting cases —
// ties, more columns than items, zero-height items, gaps — testable with plain
// numbers, and it is also why nothing here measures: an item's height is a prop,
// not something read from the DOM.
//
// Decisions:
//
// 1. Columns are equal shares of the container width, expressed as percentages,
//    so the layout follows a resize without measurement. `gap` is therefore the
//    *vertical* gap between stacked items; the horizontal gutter belongs to the
//    item slot's own padding, which is a stylesheet decision and cannot be
//    subtracted from a percentage without knowing the container's pixel width.
// 2. Items are absolutely positioned and a spacer under them carries the
//    content height. The root can then be a scroll container without a layout
//    pass, and a host can give it any height it likes.
// 3. `onVisibleChange` is driven by scroll, coalesced through an injected
//    scheduler, and only fired when the visible set actually changed. Reporting
//    on every frame of a scroll would turn a cheap callback into a render storm.
//    The root only scrolls when the host gives it a `height`; with the default
//    0 it grows to its content, which is the right default for a page section
//    and the wrong one for a panel that is meant to scroll itself.
// 4. Rows are listitems and they are the list's own children. The spacer that
//    carries the content height comes after them and is aria-hidden: a spacer
//    between the list and its items hides the items from the accessibility
//    tree. Positions are percentages/absolute, so every row carries
//    aria-setsize and a 1-based aria-posinset (it has no stable DOM sibling
//    order to infer the set from).
//
// Virtualisation is deliberately absent: this batch renders every item so the
// layout is inspectable and the visible-set callback has something real to
// report. Composing it with @ui-kit/virtual later means replacing the item list
// with the window's slice and keeping `layoutWaterfall` as the position source;
// the two do not conflict, because both express position as absolute top/height.
//
// @stable — follows semver.

import { createScheduler } from "@ui-kit/motion";
import type { Scheduler } from "@ui-kit/motion";
import { defineComponent, prop } from "../component";
import type { Child } from "../render";

/** One item's identity and measured height, in pixels. */
export interface WaterfallItem {
  readonly id: string;
  readonly height: number;
}

/** Where {@link layoutWaterfall} put an item. */
export interface WaterfallPlacement {
  readonly id: string;
  /** Zero-based column index, left to right. */
  readonly column: number;
  /** Distance from the container's top, in pixels. */
  readonly top: number;
  /** The item's height after normalisation, in pixels. */
  readonly height: number;
}

/** A finite item height, or 0 for anything a layout cannot use. */
function usableHeight(height: number): number {
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/** A finite positive gap, or 0. */
function usableGap(gap: number): number {
  return Number.isFinite(gap) && gap > 0 ? gap : 0;
}

/** The column count a layout actually uses: at least one, and a whole number. */
export function waterfallColumns(columns: number): number {
  return Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1;
}

/**
 * Places items into the shortest column, breaking ties to the leftmost.
 *
 * Ties go left because "shortest" is otherwise ambiguous and an arbitrary
 * tiebreak would make the same input render differently between runs. Items
 * keep their input order in the returned array, so a caller can zip host
 * children into placements without re-sorting.
 */
export function layoutWaterfall(
  items: readonly WaterfallItem[],
  columns: number,
  gap: number,
): WaterfallPlacement[] {
  const count = waterfallColumns(columns);
  const spacing = usableGap(gap);
  const bottoms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    bottoms.push(0);
  }
  const placements: WaterfallPlacement[] = [];
  for (const item of items) {
    let shortest = 0;
    for (let column = 1; column < count; column += 1) {
      const bottom = bottoms[column] ?? 0;
      if (bottom < (bottoms[shortest] ?? 0)) {
        shortest = column;
      }
    }
    const top = bottoms[shortest] ?? 0;
    const height = usableHeight(item.height);
    bottoms[shortest] = top + height + spacing;
    placements.push({ id: item.id, column: shortest, top, height });
  }
  return placements;
}

/** The height a container needs to show every placement, in pixels. */
export function waterfallContentHeight(placements: readonly WaterfallPlacement[]): number {
  let total = 0;
  for (const placement of placements) {
    total = Math.max(total, placement.top + placement.height);
  }
  return total;
}

/**
 * The ids whose boxes intersect the viewport window [scrollTop, +viewportHeight).
 *
 * An empty or negative viewport sees nothing; a null-height item at the window's
 * top edge still counts as visible because its box starts inside the window.
 */
export function visibleWaterfallItems(
  placements: readonly WaterfallPlacement[],
  scrollTop: number,
  viewportHeight: number,
): string[] {
  const top = Number.isFinite(scrollTop) ? scrollTop : 0;
  const height = Number.isFinite(viewportHeight) ? viewportHeight : 0;
  if (height <= 0) {
    return [];
  }
  const bottom = top + height;
  const visible: string[] = [];
  for (const placement of placements) {
    if (placement.top + placement.height > top && placement.top < bottom) {
      visible.push(placement.id);
    }
  }
  return visible;
}

export const waterfall = defineComponent({
  name: "waterfall",
  props: {
    /** The items to place; each carries the height the host wants it rendered at. */
    items: prop.list<WaterfallItem>([]),
    /** How many equal columns to use. */
    columns: prop.number(2),
    /** Vertical gap between stacked items, in pixels. */
    gap: prop.number(8),
    /** Height of the scroll container, in pixels. 0 (the default) means the
     * root grows to its content instead of scrolling it. */
    height: prop.number(0),
    /** The container's accessible name. */
    label: prop.text(""),
    /** Reports the visible id set whenever it changes on scroll. */
    onVisibleChange: prop.fn<(ids: string[]) => void>(),
    /** Item content, positionally: children[i] is items[i]. */
    children: prop.list<Child>([]),
    /** Frame injection for scroll coalescing. Keep it stable for the instance's life. */
    scheduler: prop.data<Scheduler>(),
  },
  setup({ props }) {
    let root: HTMLElement | undefined;
    let frame: number | null = null;
    let lastReported: string | undefined;

    const scheduler = props.peek().scheduler ?? createScheduler();

    const report = (): void => {
      if (!root) {
        return;
      }
      const current = props.peek();
      const placements = layoutWaterfall(current.items, current.columns, current.gap);
      const ids = visibleWaterfallItems(placements, root.scrollTop, root.clientHeight);
      const signature = ids.join("\u0000");
      if (signature === lastReported) {
        return;
      }
      lastReported = signature;
      current.onVisibleChange?.(ids);
    };

    const onScroll = (): void => {
      if (frame !== null) {
        return;
      }
      frame = scheduler.request(() => {
        frame = null;
        report();
      });
    };

    return {
      mount(element) {
        root = element;
        element.addEventListener("scroll", onScroll);
        return () => {
          element.removeEventListener("scroll", onScroll);
          if (frame !== null) {
            scheduler.cancel(frame);
            frame = null;
          }
          root = undefined;
          lastReported = undefined;
        };
      },
      view() {
        const current = props();
        const columns = waterfallColumns(current.columns);
        const placements = layoutWaterfall(current.items, current.columns, current.gap);
        const contentHeight = waterfallContentHeight(placements);
        const share = 100 / columns;

        // Items first, spacer last: the list's listitems are its own children and
        // no non-item element stands between the list and them.
        const children: Child[] = [];

        for (let position = 0; position < placements.length; position += 1) {
          const placement = placements[position];
          if (!placement) {
            continue;
          }
          const content = current.children[position];
          children.push({
            tag: "div",
            key: placement.id,
            attrs: {
              role: "listitem",
              "data-id": placement.id,
              // The set is every placed item; the position is 1-based. Without
              // these a screen reader cannot tell how many rows the list has.
              "aria-setsize": placements.length,
              "aria-posinset": position + 1,
              "data-column": placement.column,
              "data-part": "item",
              style: [
                "position: absolute",
                "box-sizing: border-box",
                "top: " + String(placement.top) + "px",
                "left: " + String(placement.column * share) + "%",
                "width: " + String(share) + "%",
                "height: " + String(placement.height) + "px",
              ].join("; "),
            },
            children: content === undefined ? [] : [content],
          });
        }

        children.push({
          tag: "div",
          key: "spacer",
          attrs: {
            "data-part": "spacer",
            "aria-hidden": "true",
            style: "height: " + String(contentHeight) + "px",
          },
        });

        // 0 means "as tall as the content": the root grows and the page scrolls.
        // A positive height makes the root its own scroll container, which is
        // what onVisibleChange needs to be reachable.
        const height = Number.isFinite(current.height) && current.height > 0 ? current.height : 0;
        return {
          tag: "div",
          attrs: {
            role: "list",
            "aria-label": current.label === "" ? undefined : current.label,
            "data-part": "container",
            "data-slot": "waterfall",
            "data-columns": columns,
            "data-count": placements.length,
            style:
              height > 0
                ? "position: relative; overflow: auto; height: " + String(height) + "px"
                : "position: relative; overflow: auto",
          },
          children,
        };
      },
    };
  },
});
