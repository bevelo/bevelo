// A virtual list: the root is the scroller, and only the rows in view exist in
// the DOM. The window itself is not this component's maths: foundation/lists'
// listWindow turns a count, a scroll position, a viewport and a row height into
// the slice to render, and @ui-kit/virtual's createVirtualizer supplies the
// event-driven half a pure function cannot — scroll and resize, coalesced. This
// component reads the numbers (from props, or from the element's box, or from the
// binding's measurement) and renders the slice; it computes no window of its own.
//
// Rows are placeholders. Every visible index renders an empty
// <div data-index role="listitem"> with a fixed inline height; a host (or the
// adapter above it) fills that element with the row's content. The rows are
// direct children of the role="list" root, and the spacer that reserves the
// data set's height comes after them: list semantics only work when the
// listitems are the list's own children, and aria-rowcount is not a list
// attribute at all. A windowed list has no stable item count in the DOM, so
// every row carries aria-setsize (the data count) and aria-posinset (its
// 1-based position in that set) — that is what lets a screen reader announce
// "row 4 of 5000" while four rows exist. Rejected: the spacer as the items'
// wrapper (the first version's markup), which puts a non-list element between
// the list and its items, and aria-rowcount, which is a table/grid attribute
// no screen reader reads on a list. Rejected alternative: a render prop
// returning row content, which would make the description tree depend on host
// data and turn every patch into a comparison of markup this component cannot
// key. A row that stays visible keeps its DOM node,
// and therefore the content a host put in it, across a scroll; a row that leaves
// the window is destroyed and has to be filled again when it comes back.
//
// The fixed height is what keeps the window honest: a row that grew with its
// content would move every row below it and invalidate the range it was rendered
// for.
//
// @stable — follows semver.

import { createScheduler } from "@ui-kit/motion";
import { createVirtualizer } from "@ui-kit/virtual";
import type { Virtualizer, VirtualizerAlign } from "@ui-kit/virtual";
import { defineComponent, prop } from "../component";
import { listWindow, scrollToIndex as windowScrollToIndex } from "../foundation/lists";
import type { ListWindow } from "../foundation/lists";
import type { Child } from "../render";

/** Where {@link virtualList}'s scrollToIndex puts an item in the viewport. */
export type VirtualListAlign = VirtualizerAlign;

/** The rendered window: [start, end), the same half-open interval
 * foundation/lists' listWindow returns. */
export interface VirtualListVisibleRange {
  readonly start: number;
  /** Exclusive: end - start rows are rendered. */
  readonly end: number;
}

/**
 * A range the binding reported, tagged with the props it was measured under.
 *
 * The tag is the whole point: a range computed for 100 items must not describe a
 * list that now holds 5, and the virtualizer only hears about data changes
 * through the next scroll or resize it sees. Comparing the tag is what lets a
 * prop change re-window immediately, without an effect that would render the
 * window twice.
 */
interface MeasuredWindow {
  readonly range: ListWindow;
  readonly count: number;
  readonly itemSize: number;
  readonly overscan: number;
  readonly height: number;
}

/**
 * A windowed list.
 *
 * The host owns the data; this component owns which slice of it exists. Rows are
 * empty, fixed-height placeholders keyed by data-index for the host to fill,
 * which is what keeps a windowed list cheap while the content stays the host's
 * business.
 */
export const virtualList = defineComponent({
  name: "virtual-list",
  props: {
    /** Items in the data set, not items rendered: aria-setsize and the spacer use it. */
    count: prop.number(0),
    /** Height of one row, in pixels. Rows are fixed-height because a window
     * computed from varying heights would need measurement this layer does not own. */
    itemSize: prop.number(32),
    /** Extra rows rendered above and below the viewport. */
    overscan: prop.number(3),
    /** Height of the scroller, in pixels. It is the first frame's viewport; from
     * the first scroll on, the element's own box is the truth. */
    height: prop.number(300),
    /** Accessible name for the list. */
    label: prop.text(""),
    /** Row content, by data index. Without it a row is an empty placeholder the
     * host fills; with it the row's children come from here, which is what the
     * adapters use to accept JSX rows. The seam is a function of the index only,
     * so a row's description depends on its data position, not on host state
     * that a re-render would not describe. */
    renderRow: prop.fn<(index: number) => readonly Child[] | undefined>(),
  },
  setup({ props, scope, signal }) {
    let root: HTMLElement | undefined;
    let virtualizer: Virtualizer | undefined;
    // The virtualizer captures its overscan when it is created, so the value it
    // was built with is remembered here: a changed prop rebuilds the binding
    // rather than leaving it measuring with a stale window.
    let boundOverscan = props.peek().overscan;

    const measured = signal<MeasuredWindow | undefined>(undefined);

    const range = scope.computed<ListWindow>(() => {
      const p = props();
      const live = measured();
      if (
        live !== undefined &&
        live.count === p.count &&
        live.itemSize === p.itemSize &&
        live.overscan === p.overscan &&
        live.height === p.height
      ) {
        return live.range;
      }
      // No binding, or one whose last measurement described older props. The
      // viewport is the element's box once it has one and the height prop until
      // then, because the first paint happens before the host has inserted the
      // element. Both are facts about this element; the arithmetic over them is
      // foundation/lists'.
      const viewport = root !== undefined && root.clientHeight > 0 ? root.clientHeight : p.height;
      return listWindow({
        count: p.count,
        scroll: root?.scrollTop ?? 0,
        viewport,
        overscan: p.overscan,
        size: p.itemSize,
      });
    });

    const stopBinding = (): void => {
      virtualizer?.destroy();
      virtualizer = undefined;
    };

    const startBinding = (element: HTMLElement): void => {
      const p = props.peek();
      boundOverscan = p.overscan;
      virtualizer = createVirtualizer(element, {
        // Count and item size are read through getters so data changes reach the
        // next frame without rebuilding the listeners.
        count: () => props.peek().count,
        itemSize: () => props.peek().itemSize,
        overscan: p.overscan,
        // The virtualizer batches scroll through a frame driver; @ui-kit/motion's
        // scheduler is the same shape and already carries the rAF/setTimeout
        // fallback. Rejected alternative: a second frame driver in this package.
        scheduler: createScheduler(),
        onRange: (next) => {
          const current = props.peek();
          measured.set({
            range: next,
            count: current.count,
            itemSize: current.itemSize,
            overscan: boundOverscan,
            height: current.height,
          });
        },
      });
      // The constructor stays deliberately silent: its first frame is the one
      // this view has already rendered from the props.
    };

    // Only overscan needs a rebuild; every other window input is either read
    // through a getter or re-derived by the range computed above.
    scope.effect(() => {
      const overscan = props().overscan;
      if (virtualizer === undefined || overscan === boundOverscan || root === undefined) {
        return;
      }
      const element = root;
      stopBinding();
      startBinding(element);
    });

    return {
      api: {
        /**
         * Scrolls so the given index sits at the start, centre or end of the viewport.
         * foundation/lists' `scrollToIndex` decides the position (it clamps to the
         * scrollable range); writing it to the scroller and asking the binding to
         * re-measure is this component's half, because the binding owns the element
         * and only it can report a range it did not compute.
         */
        scrollToIndex(index: number, align: VirtualListAlign = "start"): void {
          const element = root;
          if (element === undefined || virtualizer === undefined) {
            return;
          }
          const p = props.peek();
          element.scrollTop = windowScrollToIndex(
            {
              count: p.count,
              scroll: element.scrollTop,
              viewport: element.clientHeight,
              overscan: p.overscan,
              size: p.itemSize,
            },
            index,
            align,
          );
          virtualizer.update();
        },
        /** The window on screen right now. */
        visibleRange(): VirtualListVisibleRange {
          const current = range();
          return { start: current.start, end: current.end };
        },
      },
      mount(element) {
        root = element;
        startBinding(element);
        return () => {
          stopBinding();
          root = undefined;
        };
      },
      view() {
        const p = props();
        const current = range();
        // A host can pass a count that is not a whole number of rows: NaN from a
        // failed fetch, a negative from a filter, a fraction from a length that
        // changed mid-frame. The range maths normalises it, so the ARIA and the
        // empty state agree with the window; otherwise a screen reader announces
        // rows that were never rendered.
        const count = Number.isFinite(p.count) && p.count > 0 ? Math.floor(p.count) : 0;
        const rows: Child[] = [];
        for (let index = current.start; index < current.end; index += 1) {
          // Row content is read per index, never stored: the window moves, the
          // host's data does not.
          const content =
            typeof p.renderRow === "function" ? p.renderRow(index) : undefined;
          rows.push({
            tag: "div",
            ...(content === undefined ? {} : { children: content }),
            // Keyed by index so a window that moves by one keeps the nodes it
            // still shows, and the host content inside them.
            key: index,
            attrs: {
              "data-index": index,
              role: "listitem",
              // The set is the data set, and this row's place in it is 1-based:
              // the window is a projection, not the list itself.
              "aria-setsize": count,
              "aria-posinset": index + 1,
              // border-box so a host's padding stays inside the height it was
              // given instead of pushing the rows below it out of place.
              style: [
                "position: absolute",
                "box-sizing: border-box",
                "left: 0",
                "right: 0",
                "top: " + (current.offset + (index - current.start) * p.itemSize) + "px",
                "height: " + p.itemSize + "px",
              ].join("; "),
            },
          });
        }
        // The rows come first and are the list's own children; the spacer that
        // reserves the data set's height follows them, so no non-item element
        // stands between the list and its listitems. It is aria-hidden because
        // it is geometry, not content.
        const children: Child[] = [...rows];
        children.push({
          tag: "div",
          key: "spacer",
          attrs: {
            "data-part": "spacer",
            "aria-hidden": "true",
            // The whole list's height, so the scrollbar describes the data
            // while only the window exists as elements.
            style: "position: relative; height: " + current.total + "px;",
          },
        });
        if (count === 0) {
          // An empty state is a slot, not copy: the component has no message of
          // its own to show, so it renders the element a host styles or fills.
          children.push({ tag: "div", key: "empty", attrs: { "data-empty": "" } });
        }
        return {
          tag: "div",
          attrs: {
            role: "list",
            // Focusable so the keyboard can scroll the list, which is the whole
            // point of a scroll container owning the window.
            tabindex: 0,
            "aria-label": p.label === "" ? undefined : p.label,
            // Half-open, matching the range the window was computed from: "0-13"
            // is indexes 0 through 12.
            "data-visible": current.start + "-" + current.end,
            // Relative so the absolutely positioned rows are laid out against
            // the content box: their top values are content offsets, and they
            // scroll with the spacer that gives the scroller its height.
            style: "position: relative; height: " + p.height + "px; overflow: auto;",
          },
          children,
        };
      },
    };
  },
});
