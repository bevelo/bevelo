// The DOM half of the virtual list: observe the scroller, report plain viewport
// facts, and write the scroll positions the primitive calculates. The primitive
// receives only numbers; every adapter drives the scroller through this one
// controller and calls `measure` after each commit, because a count, row height
// or host style change can alter the window without a scroll event.
//
// @experimental — the shape may change in any minor release.

import { createScheduler } from "@ui-kit/motion";
import { observeViewport } from "@ui-kit/virtual";
import type { ViewportFacts } from "@ui-kit/virtual";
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
    if (node !== null) publish({ scrollTop: node.scrollTop, viewportHeight: node.clientHeight });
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
