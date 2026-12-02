// The DOM half of the virtual list: observe the scroller, report plain viewport
// facts, and write the scroll positions the primitive calculates. The primitive
// receives only numbers; every adapter drives the scroller through this one
// controller and calls `measure` after each commit, because a count, row height
// or host style change can alter the window without a scroll event.
//
// @experimental — the shape may change in any minor release.

import { createScheduler } from "@bevelo/motion";
import { observeViewport } from "@bevelo/virtual";
import type { ViewportFacts } from "@bevelo/virtual";
import type {
  PrimitiveVirtualListApi,
  PrimitiveVirtualListOptions,
  VirtualListAlign,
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
const virtualListControllers = new WeakMap<PrimitiveVirtualListApi, VirtualListController>();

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
  const scheduler = createScheduler();
  const publish = (facts: ViewportFacts): void => {
    const fallback = ctx.options().height ?? 300;
    ctx.api.setViewportMetrics({
      scrollTop: facts.scrollTop,
      viewportHeight: facts.viewportHeight > 0 ? facts.viewportHeight : fallback,
    });
  };
  const measure = (): void => {
    publish({
      scrollTop: element.scrollTop,
      viewportHeight: element.clientHeight,
      scrollLeft: element.scrollLeft,
      viewportWidth: element.clientWidth,
    });
  };
  const stopObserving = observeViewport(element, { scheduler, onViewport: publish });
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
  const scheduler = createScheduler();
  let node: HTMLElement | null = null;
  let stopObserving: (() => void) | undefined;

  const publish = (facts: ViewportFacts): void => {
    const fallback = options().height ?? 300;
    api.setViewportMetrics({
      scrollTop: facts.scrollTop,
      viewportHeight: facts.viewportHeight > 0 ? facts.viewportHeight : fallback,
    });
  };

  const measure = (): void => {
    if (node !== null) {
      publish({
        scrollTop: node.scrollTop,
        viewportHeight: node.clientHeight,
        scrollLeft: node.scrollLeft,
        viewportWidth: node.clientWidth,
      });
    }
  };

  return {
    attach(value) {
      const element = value instanceof HTMLElement ? value : null;
      if (element === node) return;
      stopObserving?.();
      node = element;
      stopObserving = element === null ? undefined : observeViewport(element, { scheduler, onViewport: publish });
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
