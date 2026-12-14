// A virtual list on the headless kernel: options and measured viewport facts in,
// the rendered window out.
//
// The primitive is DOM-free. The adapter owns the scroller, listens for scroll
// and resize through the virtual package's DOM binding layer, and reports plain
// measurements here:
//
//   setViewportMetrics   scrollTop and viewportHeight, measured by the adapter
//   scrollTargetForIndex the pure target position for an imperative scroll
//   visibleRange         the window on screen right now
//
// Writing that target to the element is the adapter's half of scrollToIndex.
// Core never receives the element, so it cannot capture one, measure one, or
// scroll one.
//
// Row content is the adapter's business. Core's SlotDefinition has no children,
// so `row` is a placeholder part: the wrapper or composition Rows part
// renders it and puts the host's content inside. The primitive does not carry a
// renderRow option; content is not behavior.
//
// The parts carry this markup exactly: rows first as the
// list's own children, then the spacer that reserves the data set's height, then
// the empty slot. A spacer between the list and its listitems is what hides the
// items from the accessibility tree, which is why the order is not negotiable.
//
// @stable

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { alignedOffset, computeRange, createUniformSizeIndex, toRangeIndex } from "@bevelo/virtual/core";
import type { Range, SizeIndexReader } from "@bevelo/virtual/core";
import { bindVirtualListViewport, scrollVirtualListToIndex } from "../bindings/virtual-list";

/** Where a scrollToIndex call puts an item in the viewport. */
export type VirtualListAlign = "start" | "center" | "end";

/** Plain measurements of the scroller, supplied by the adapter. */
export interface VirtualListViewportMetrics {
  readonly scrollTop: number;
  readonly viewportHeight: number;
}

/** The rendered window: [start, end), the half-open interval @bevelo/virtual ranges use. */
export interface VirtualListVisibleRange {
  readonly start: number;
  /** Exclusive: end - start rows are rendered. */
  readonly end: number;
}

export type PrimitiveVirtualListOptions = {
  /** Items in the data set, not items rendered: aria-setsize and the spacer use it. */
  count?: number;
  /** Height of one row, in pixels. */
  itemSize?: number;
  /** Extra rows rendered above and below the viewport. */
  overscan?: number;
  /** Height of the scroller, in pixels. It is the first frame's viewport until
   * the adapter reports a measurement. */
  height?: number;
  /** Accessible name for the list. */
  label?: string;
};

export type PrimitiveVirtualListState = {
  /** First rendered row. */
  start: number;
  /** Exclusive: `end - start` rows are rendered. */
  end: number;
  /** Pixel offset of `start` from the top of the list. */
  offset: number;
  /** Pixel height of the whole data set, for the spacer. */
  total: number;
  /** Latest adapter-reported scroll position, or zero before measurement. */
  scrollTop: number;
  /** Latest adapter-reported viewport height, or the height prop before measurement. */
  viewportHeight: number;
  /** Whether viewportHeight came from the adapter rather than the height prop. */
  viewportMeasured: boolean;
};

export type PrimitiveVirtualListApi = {
  /** Re-windows from plain facts measured by the adapter. */
  setViewportMetrics(metrics: VirtualListViewportMetrics): void;
  /** The pure scroll position that would put `index` at the requested alignment. */
  scrollTargetForIndex(index: number, align?: VirtualListAlign): number;
  /** Performs the scroll on the bound scroller; false when none is mounted. */
  scrollToIndex(index: number, align?: VirtualListAlign): boolean;
  /** The window on screen right now. */
  visibleRange(): VirtualListVisibleRange;
};

const DEFAULT_ITEM_SIZE = 32;
const DEFAULT_OVERSCAN = 3;
const DEFAULT_HEIGHT = 300;

/** A whole number of rows; a broken count is no rows. */
function wholeRows(count: number): number {
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** A pixel length a browser could report; invalid input is no movement or no box. */
function pixels(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The prefix-sum index of the rows the props describe: every row is `itemSize` tall. */
function sizeIndexOf(options: PrimitiveVirtualListOptions): SizeIndexReader {
  const itemSize = options.itemSize ?? DEFAULT_ITEM_SIZE;
  return createUniformSizeIndex({ count: options.count ?? 0, size: itemSize });
}

/** The window the props describe at a scroll position and a viewport size. */
function windowAt(
  options: PrimitiveVirtualListOptions,
  scroll: number,
  viewport: number,
): Range {
  const index = sizeIndexOf(options);
  return computeRange({
    count: index.count,
    scroll,
    viewport,
    overscan: options.overscan ?? DEFAULT_OVERSCAN,
    estimate: (i) => index.sizeOf(i),
    index: toRangeIndex(index),
  });
}

function stateFor(
  options: PrimitiveVirtualListOptions,
  scrollTop: number,
  viewportHeight: number,
  viewportMeasured: boolean,
): PrimitiveVirtualListState {
  const range = windowAt(options, scrollTop, viewportHeight);
  return {
    start: range.start,
    end: range.end,
    offset: range.offset,
    total: range.total,
    scrollTop,
    viewportHeight,
    viewportMeasured,
  };
}

/** The window before anything is measured: the first paint's viewport is the prop. */
function initialState(options: PrimitiveVirtualListOptions): PrimitiveVirtualListState {
  const viewport = options.height ?? DEFAULT_HEIGHT;
  return stateFor(options, 0, viewport, false);
}

export const virtualListPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveVirtualListOptions,
  PrimitiveVirtualListState,
  PrimitiveVirtualListApi
>({
  name: "virtual-list",
  defaults: {
    count: 0,
    itemSize: DEFAULT_ITEM_SIZE,
    overscan: DEFAULT_OVERSCAN,
    height: DEFAULT_HEIGHT,
    label: "",
  },
  options: {
    count: "number",
    itemSize: "number",
    overscan: "number",
    height: "number",
    label: "string",
  },
  state: (options) => initialState(options),
  sync: (options, state) =>
    stateFor(
      options,
      state.scrollTop,
      state.viewportMeasured ? state.viewportHeight : options.height ?? DEFAULT_HEIGHT,
      state.viewportMeasured,
    ),
  api: ({ get, set, options }) => {
    let self: PrimitiveVirtualListApi | undefined;
    const api: PrimitiveVirtualListApi = {
    setViewportMetrics(metrics) {
      const scrollTop = pixels(metrics.scrollTop);
      const viewportHeight = pixels(metrics.viewportHeight);
      const next = stateFor(options(), scrollTop, viewportHeight, true);
      const prev = get();
      if (
        prev.start === next.start &&
        prev.end === next.end &&
        prev.offset === next.offset &&
        prev.total === next.total &&
        prev.scrollTop === next.scrollTop &&
        prev.viewportHeight === next.viewportHeight &&
        prev.viewportMeasured === next.viewportMeasured
      ) {
        return;
      }
      set(next);
    },
    scrollTargetForIndex(index, align = "start") {
      const sizes = sizeIndexOf(options());
      const state = get();
      const at = Math.min(sizes.count - 1, Math.max(0, Math.floor(index)));
      return alignedOffset(
        sizes,
        Number.isNaN(at) ? 0 : at,
        align,
        { start: state.scrollTop, size: state.viewportHeight },
        { start: 0, end: 0 },
      );
    },
    scrollToIndex(index, align = "start") {
      return self !== undefined && scrollVirtualListToIndex(self, index, align);
    },
    visibleRange() {
      const current = get();
      return { start: current.start, end: current.end };
    },
    };
    self = api;
    return api;
  },
  slots: (_state, options) => {
    const count = wholeRows(options.count ?? 0);
    const itemSize = options.itemSize ?? DEFAULT_ITEM_SIZE;
    const height = options.height ?? DEFAULT_HEIGHT;
    const label = options.label ?? "";

    const rootState = (current: PrimitiveVirtualListState): Record<string, unknown> => ({
      start: current.start,
      end: current.end,
      offset: current.offset,
      total: current.total,
      count,
    });

    const rootAttrs = (current: PrimitiveVirtualListState): Record<string, AttrValue> => ({
      role: "list",
      // Focusable so the keyboard can scroll the list, which is the whole point
      // of a scroll container owning the window.
      tabindex: 0,
      "aria-label": label === "" ? undefined : label,
      // Half-open, matching the range the window was computed from: "0-13" is
      // indexes 0 through 12.
      "data-visible": String(current.start) + "-" + String(current.end),
      // Relative so the absolutely positioned rows are laid out against the
      // content box: their top values are content offsets, and they scroll with
      // the spacer that gives the scroller its height.
      style: "position: relative; height: " + String(height) + "px; overflow: auto;",
    });

    const rowAttrs = (
      current: PrimitiveVirtualListState,
      index: number,
    ): Record<string, AttrValue> => ({
      "data-index": index,
      role: "listitem",
      // The set is the data set, and this row's place in it is 1-based: the
      // window is a projection, not the list itself.
      "aria-setsize": count,
      "aria-posinset": index + 1,
      // border-box so a host's padding stays inside the height it was given
      // instead of pushing the rows below it out of place.
      style: [
        "position: absolute",
        "box-sizing: border-box",
        "left: 0",
        "right: 0",
        "top: " + String(current.offset + (index - current.start) * itemSize) + "px",
        "height: " + String(itemSize) + "px",
      ].join("; "),
    });

    return {
      root: {
        tag: "div",
        role: "list",
        selects: (current, currentOptions) => [
          current.start,
          current.end,
          current.offset,
          current.total,
          currentOptions.count,
          currentOptions.height,
          currentOptions.label,
        ],
        bind: (el, ctx) => bindVirtualListViewport(el, ctx),
        state: rootState,
        attrs: rootAttrs,
      },
      // One part per data index, not per rendered position: a row's identity is
      // its place in the data set, and `when` keeps out-of-window indexes absent.
      row: {
        tag: "div",
        role: "listitem",
        selects: (current, currentOptions, address) => [
          current.start,
          current.end,
          current.offset,
          currentOptions.itemSize,
          currentOptions.count,
          address.index,
        ],
        when: (current, _options, address) =>
          address.index !== undefined &&
          address.index >= current.start &&
          address.index < current.end,
        state: (current, _options, address) => ({
          index: address.index ?? 0,
          start: current.start,
          end: current.end,
        }),
        attrs: (current, _options, address) => rowAttrs(current, address.index ?? 0),
      },
      spacer: {
        tag: "div",
        // Geometry, not content: aria-hidden because it is not the list's item.
        attrs: (current): Record<string, AttrValue> => ({
          "data-part": "spacer",
          "aria-hidden": "true",
          // The whole list's height, so the scrollbar describes the data while
          // only the window exists as elements.
          style: "position: relative; height: " + String(current.total) + "px;",
        }),
      },
      empty: {
        tag: "div",
        // An empty state is a slot, not copy: the component has no message of
        // its own to show, so it renders the element a host styles or fills.
        when: () => count === 0,
        attrs: (): Record<string, AttrValue> => ({ "data-empty": "" }),
      },
    };
  },
  agent: {
    actions: {
      scrollToIndex: { args: { index: "number" } },
      visibleRange: {},
    },
  },
});
