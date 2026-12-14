// The DOM half of the virtual list: observe the scroller, report plain viewport
// facts, and write the scroll positions the primitive calculates. The primitive
// receives only numbers; every adapter drives the scroller through this one
// controller and calls `measure` after each commit, because a count, row height
// or host style change can alter the window without a scroll event.
//
// @stable

import { observeSize, onScroll } from "@bevelo/runtime";
import type {
  PrimitiveVirtualListApi,
  PrimitiveVirtualListOptions,
  VirtualListAlign,
  VirtualListViewportMetrics,
} from "../primitives/virtual-list";

export interface VirtualListBinding {
  /** A stable ref: the scroller to observe, or null when it unmounts. */
  readonly attach: (node: unknown) => void;
  /** Reports the scroller's current position and size to the primitive. */
  readonly measure: () => void;
  readonly scrollToIndex: (index: number, align?: VirtualListAlign) => void;
  readonly dispose: () => void;
}


interface VirtualListController {
  node: HTMLElement | null;
  measure: () => void;
}

/** Live scrollers by primitive api, so the api can perform what it calculates. */
const virtualListControllers = /* @__PURE__ */ new WeakMap<PrimitiveVirtualListApi, VirtualListController>();

/**
 * Calls `report` in the read pass after each scroll and each box resize of
 * `element`. Returns the unsubscribe.
 */
function observeScroller(element: HTMLElement, report: () => void): () => void {
  const offScroll = onScroll(element, report);
  const offSize = observeSize(element, report);
  return () => {
    offScroll();
    offSize();
  };
}

/** The scroller's position and height as the primitive takes them; a box not laid out yet reads as the height prop. */
function metricsOf(element: HTMLElement, options: PrimitiveVirtualListOptions): VirtualListViewportMetrics {
  return {
    scrollTop: element.scrollTop,
    viewportHeight: element.clientHeight > 0 ? element.clientHeight : options.height ?? 300,
  };
}

/**
 * Performs the scroll the primitive calculates, when the scroller is bound.
 * Returns whether a scroller received it.
 */
export function scrollVirtualListToIndex(
  api: PrimitiveVirtualListApi,
  index: number,
  align?: VirtualListAlign,
): boolean {
  const controller = virtualListControllers.get(api);
  if (controller?.node == null) return false;
  controller.node.scrollTop = api.scrollTargetForIndex(index, align);
  controller.measure();
  return true;
}

/**
 * The viewport slot's binding: observes the scroller, reports plain facts and
 * re-measures after every commit, because a count, row height or host style
 * change can alter the window without a scroll event.
 */
export function bindVirtualListViewport(
  element: HTMLElement,
  ctx: {
    readonly api: PrimitiveVirtualListApi;
    readonly options: () => PrimitiveVirtualListOptions;
    readonly onCommit?: (listener: () => void) => () => void;
  },
): () => void {
  const measure = (): void => {
    ctx.api.setViewportMetrics(metricsOf(element, ctx.options()));
  };
  const stopObserving = observeScroller(element, measure);
  virtualListControllers.set(ctx.api, { node: element, measure });
  const offCommit = ctx.onCommit?.(measure);
  measure();
  return () => {
    stopObserving();
    offCommit?.();
    if (virtualListControllers.get(ctx.api)?.node === element) {
      virtualListControllers.delete(ctx.api);
    }
  };
}

/** Creates the controller that binds one host-owned scroller to the primitive. */
export function createVirtualListBinding(
  api: PrimitiveVirtualListApi,
  options: () => PrimitiveVirtualListOptions,
): VirtualListBinding {
  let node: HTMLElement | null = null;
  let stopObserving: (() => void) | undefined;

  const measure = (): void => {
    if (node !== null) api.setViewportMetrics(metricsOf(node, options()));
  };

  return {
    attach(value) {
      const element = value instanceof HTMLElement ? value : null;
      if (element === node) return;
      stopObserving?.();
      node = element;
      stopObserving = element === null ? undefined : observeScroller(element, measure);
    },
    measure,
    scrollToIndex(index, align = "start") {
      if (node === null) return;
      node.scrollTop = api.scrollTargetForIndex(index, align);
      measure();
    },
    dispose() {
      stopObserving?.();
      stopObserving = undefined;
      node = null;
    },
  };
}
