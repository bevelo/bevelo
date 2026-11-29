// Shared DOM bindings for the tabs family: keyboard focus following on the
// tablist, selection indicator box measurement via ResizeObserver, and the
// default reading-direction probe. Keeping these here rather than inside each
// adapter avoids duplicating focus/observer glue across all five frameworks.
//
// @experimental — internal DOM binding helpers for tabsPrimitive.

import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { readDirectionForKey } from "./roving-dom";

/** Default reading-direction probe resolved from the DOM target's computed direction. */
export const readTabsDirection = readDirectionForKey;

interface TabsFocusState {
  readonly focused: string;
  readonly focusRequest: number;
}

interface TabsFocusApi {
  tabId(value: string): string;
}

interface TabsIndicatorApi extends TabsFocusApi {
  selectedValue(): string | undefined;
}

function measureTabsIndicator(
  list: HTMLElement,
  indicatorEl: HTMLElement,
  api: TabsIndicatorApi,
): void {
  list.style.position = "relative";
  const active = api.selectedValue();
  const byId =
    active === undefined ? null : indicatorEl.ownerDocument.getElementById(api.tabId(active));
  const tab = byId instanceof HTMLElement && list.contains(byId) ? byId : null;
  if (tab === null) {
    indicatorEl.style.width = "0px";
    indicatorEl.style.height = "0px";
    return;
  }
  const listBox = list.getBoundingClientRect();
  const tabBox = tab.getBoundingClientRect();
  indicatorEl.style.left = tabBox.left - listBox.left + list.scrollLeft + "px";
  indicatorEl.style.top = tabBox.top - listBox.top + list.scrollTop + "px";
  indicatorEl.style.width = tabBox.width + "px";
  indicatorEl.style.height = tabBox.height + "px";
}

/**
 * Moves DOM focus to the tab the primitive just targeted via keyboard navigation.
 */
export function bindTabsList<
  Options extends PrimitiveOptions,
  State extends TabsFocusState,
  Api extends TabsIndicatorApi,
>(
  listEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  let lastRequest = ctx.get().focusRequest;
  const syncMountedIndicator = (): void => {
    const indicator = listEl.querySelector<HTMLElement>('[data-part="indicator"]');
    if (indicator !== null) {
      measureTabsIndicator(listEl, indicator, ctx.api);
    }
  };
  // In Solid/JSX child refs fire before parent insertion, so when `list`
  // itself attaches its element we perform the initial synchronous measure.
  syncMountedIndicator();
  return ctx.subscribe(() => {
    const state = ctx.get();
    if (state.focusRequest !== lastRequest) {
      lastRequest = state.focusRequest;
      if (state.focused !== "") {
        const target = listEl.ownerDocument.getElementById(ctx.api.tabId(state.focused));
        if (target instanceof HTMLElement && listEl.contains(target)) {
          target.focus();
        }
      }
    }
    syncMountedIndicator();
  });
}

/**
 * Measures the active tab relative to its tablist and positions the indicator
 * element, re-measuring on state updates and tab/list resizes.
 */
export function bindTabsIndicator<
  Options extends PrimitiveOptions,
  State extends object,
  Api extends TabsIndicatorApi,
>(
  indicatorEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  let disposed = false;
  let observer: ResizeObserver | undefined;

  const listOf = (): HTMLElement | null => {
    const parent = indicatorEl.parentElement;
    if (parent !== null && parent.getAttribute("role") === "tablist") {
      return parent;
    }
    return indicatorEl.closest<HTMLElement>('[role="tablist"]');
  };

  const measure = (): void => {
    const list = listOf();
    if (list === null) {
      return;
    }
    measureTabsIndicator(list, indicatorEl, ctx.api);
  };

  const syncObserver = (): void => {
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const list = listOf();
    if (list === null) {
      return;
    }
    observer?.disconnect();
    observer = new ResizeObserver(() => measure());
    observer.observe(list);
    for (const tab of list.querySelectorAll<HTMLElement>('[role="tab"]')) {
      observer.observe(tab);
    }
  };

  measure();
  syncObserver();
  if (listOf() === null) {
    queueMicrotask(() => {
      if (disposed) {
        return;
      }
      measure();
      syncObserver();
    });
  }

  const unsubscribe = ctx.subscribe(() => {
    measure();
    syncObserver();
  });

  return () => {
    disposed = true;
    unsubscribe();
    observer?.disconnect();
    observer = undefined;
  };
}
