// A waterfall (masonry) grid on the headless kernel.
//
// The placement maths is a pure function of the data — items drop into whichever
// column is currently shortest — and the primitive is a rendering of its result.
// That split is what makes ties, more columns than items, zero-height items and
// gaps testable with plain numbers, and it is why nothing here measures: an
// item's height is a prop, not something read from the DOM.
//
// ./waterfall-logic exports the same four pure functions; the two copies must
// stay in step on the cases that matter (ties, zero heights, non-integer
// columns).
//
// A primitive owns no element, so the scroll half is an explicit seam:
//
//   attach(element)   the adapter hands the primitive the scroller it rendered;
//                     scroll reporting is the primitive's listener from then on
//   visibleIds()      the ids whose boxes intersect the current viewport
//   placements()      where each item goes, for an adapter that renders them
//
// `onVisibleChange` is driven by scroll, coalesced through an injected scheduler
// and only fired when the visible set actually changed. Reporting on every frame
// of a scroll would turn a cheap callback into a render storm.
//
// Virtualisation is deliberately absent: every item renders so the layout is
// inspectable and the visible-set callback has something real to report.
// Composing it with @bevelo/virtual means rendering the window's slice and
// keeping `layoutWaterfall` as the position source; the two do not conflict,
// because both express position as absolute top/height.
//
// @stable

import { bindWaterfallRoot } from "../bindings/domain-behavior";
import { createScheduler } from "@bevelo/motion";
import type { Scheduler } from "@bevelo/motion";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { PrimitivePartContext } from "../primitive";
import {
  layoutWaterfall,
  visibleWaterfallItems,
  waterfallColumns,
  waterfallContentHeight,
} from "./waterfall-logic";
import type { WaterfallItem, WaterfallPlacement } from "./waterfall-logic";

export {
  layoutWaterfall,
  visibleWaterfallItems,
  waterfallColumns,
  waterfallContentHeight,
};
export type { WaterfallItem, WaterfallPlacement };

export type PrimitiveWaterfallOptions = {
  /** The items to place; each carries the height the host wants it rendered at. */
  items?: readonly WaterfallItem[];
  /** How many equal columns to use. */
  columns?: number;
  /** Vertical gap between stacked items, in pixels. */
  gap?: number;
  /** Height of the scroll container, in pixels. 0 (the default) means the root
   * grows to its content instead of scrolling it. */
  height?: number;
  /** The container's accessible name. */
  label?: string;
  /** Reports the visible id set whenever it changes on scroll. */
  onVisibleChange?: (ids: string[]) => void;
  /** Frame injection for scroll coalescing. Keep it stable for the instance's life. */
  scheduler?: Scheduler;
};

export type PrimitiveWaterfallState = {
  /** The last set `onVisibleChange` reported, in placement order. */
  visibleIds: readonly string[];
};

/** One measurement of the adapter-owned scroll viewport. */
export interface WaterfallViewportReading {
  readonly scrollTop: number;
  readonly viewportHeight: number;
}

/** The adapter's measurement channel for the scroller it rendered. */
export interface WaterfallViewportChannel {
  read(): WaterfallViewportReading;
}

export type PrimitiveWaterfallApi = {
  /** The adapter's viewport channel; null releases it. */
  attach(channel: WaterfallViewportChannel | null): void;
  /** The ids whose boxes intersect the viewport right now. */
  visibleIds(): string[];
  /** Where each item goes, in the data's order. */
  placements(): readonly WaterfallPlacement[];
  /** The viewport moved; the visible-set report follows on the next frame. */
  onScroll(): void;
  /** Recomputes the visible set from the channel and reports a change. */
  sync(): void;
};

interface WaterfallLayout {
  readonly placements: readonly WaterfallPlacement[];
  readonly contentHeight: number;
  readonly columns: number;
}

/**
 * The layout for one options object.
 *
 * `options` is replaced on every update and the placement maths is O(n), so the
 * result is cached per options identity: one compute per update rather than one
 * per part() call. The entries are collected with their options object.
 */
const layouts = /* @__PURE__ */ new WeakMap<object, WaterfallLayout>();

function layoutOf(options: PrimitiveWaterfallOptions): WaterfallLayout {
  let layout = layouts.get(options);
  if (layout === undefined) {
    const columns = waterfallColumns(options.columns ?? 2);
    const placements = layoutWaterfall(options.items ?? [], options.columns ?? 2, options.gap ?? 8);
    layout = {
      placements,
      contentHeight: waterfallContentHeight(placements),
      columns,
    };
    layouts.set(options, layout);
  }
  return layout;
}

export const waterfallPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveWaterfallOptions,
  PrimitiveWaterfallState,
  PrimitiveWaterfallApi
>({
  name: "waterfall",
  defaults: {
    items: [],
    columns: 2,
    gap: 8,
    height: 0,
    label: "",
  },
  options: {
    items: "list",
    columns: "number",
    gap: "number",
    height: "number",
    label: "string",
    onVisibleChange: "callback",
    scheduler: "value",
  },
  state: () => ({ visibleIds: [] }),
  api: ({ set, options, emit }) => {
    let viewport: WaterfallViewportChannel | undefined;
    let frame: number | null = null;
    let lastReported: string | undefined;
    // The host's scheduler when it gave one, else an own frame driver: scroll
    // coalescing is one frame either way.
    const ownScheduler = createScheduler();

    const scheduler = (): Scheduler => options().scheduler ?? ownScheduler;

    const report = (): void => {
      const current = options();
      const reading = viewport?.read();
      const visible =
        reading === undefined
          ? []
          : visibleWaterfallItems(
              layoutOf(current).placements,
              reading.scrollTop,
              reading.viewportHeight,
            );
      const signature = visible.join("\u0000");
      if (signature === lastReported) {
        return;
      }
      lastReported = signature;
      set({ visibleIds: visible });
      emit("onVisibleChange", visible);
    };

    const onScroll = (): void => {
      if (viewport === undefined || frame !== null) {
        return;
      }
      frame = scheduler().request(() => {
        frame = null;
        report();
      });
    };

    const release = (): void => {
      if (frame !== null) {
        scheduler().cancel(frame);
        frame = null;
      }
      viewport = undefined;
      lastReported = undefined;
    };

    return {
      attach(channel) {
        const next = channel ?? undefined;
        if (next === viewport) {
          return;
        }
        release();
        viewport = next;
      },
      visibleIds() {
        const reading = viewport?.read();
        if (reading === undefined) {
          return [];
        }
        return visibleWaterfallItems(
          layoutOf(options()).placements,
          reading.scrollTop,
          reading.viewportHeight,
        );
      },
      placements() {
        return layoutOf(options()).placements;
      },
      onScroll,
      sync() {
        report();
      },
    };
  },
  slots: (_state, options) => {
    const layout = layoutOf(options);
    const label = options.label ?? "";
    const requestedHeight = options.height ?? 0;
    const height = Number.isFinite(requestedHeight) && requestedHeight > 0 ? requestedHeight : 0;
    const share = 100 / layout.columns;

    const rootState = (): Record<string, unknown> => ({
      columns: layout.columns,
      count: layout.placements.length,
      contentHeight: layout.contentHeight,
    });

    const rootAttrs = (): Record<string, AttrValue> => ({
      role: "list",
      "aria-label": label === "" ? undefined : label,
      "data-part": "container",
      "data-slot": "waterfall",
      "data-columns": layout.columns,
      "data-count": layout.placements.length,
      // 0 means "as tall as the content": the root grows and the page scrolls. A
      // positive height makes the root its own scroll container, which is what
      // onVisibleChange needs to be reachable.
      style:
        height > 0
          ? "position: relative; overflow: auto; height: " + String(height) + "px"
          : "position: relative; overflow: auto",
    });

    const scrollListener = (
      _current: PrimitiveWaterfallState,
      _options: PrimitiveWaterfallOptions,
      ctx: PrimitivePartContext<
        PrimitiveWaterfallOptions,
        PrimitiveWaterfallState,
        PrimitiveWaterfallApi
      >,
    ): Record<string, () => void> => ({
      scroll: () => ctx.api.onScroll(),
    });

    const at = (index: number | undefined): WaterfallPlacement | undefined =>
      index === undefined ? undefined : layout.placements[index];

    const itemAttrs = (placement: WaterfallPlacement, position: number): Record<string, AttrValue> => ({
      role: "listitem",
      "data-id": placement.id,
      // The set is every placed item; the position is 1-based. Without these a
      // screen reader cannot tell how many rows the list has.
      "aria-setsize": layout.placements.length,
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
    });

    return {
      root: {
        tag: "div",
        role: "list",
        selects: (_current, currentOptions) => [
          currentOptions.items,
          currentOptions.columns,
          currentOptions.gap,
          currentOptions.height,
          currentOptions.label,
        ],
        state: rootState,
        attrs: rootAttrs,
        bind: bindWaterfallRoot,
        on: scrollListener,
      },
      // A second part name for the same element, so the exported
      // `WaterfallContainer` resolves to a real part.
      container: {
        tag: "div",
        role: "list",
        state: rootState,
        attrs: rootAttrs,
        on: scrollListener,
      },
      // One part per placement, in the data's order: position is the address,
      // and the id is the item's identity for a keyed adapter.
      item: {
        tag: "div",
        role: "listitem",
        selects: (_current, currentOptions, address) => [
          currentOptions.items,
          currentOptions.columns,
          currentOptions.gap,
          address.index,
        ],
        when: (_current, _options, address) => at(address.index) !== undefined,
        state: (_current, _options, address) => {
          const placement = at(address.index);
          return placement === undefined
            ? {}
            : {
                id: placement.id,
                column: placement.column,
                top: placement.top,
                height: placement.height,
                position: address.index ?? 0,
              };
        },
        attrs: (_current, _options, address) => {
          const placement = at(address.index);
          return placement === undefined ? {} : itemAttrs(placement, address.index ?? 0);
        },
      },
      spacer: {
        tag: "div",
        // Items first, spacer last: no non-item element stands between the list
        // and its listitems.
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "spacer",
          "aria-hidden": "true",
          style: "height: " + String(layout.contentHeight) + "px",
        }),
      },
    };
  },
});
