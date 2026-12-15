// Shared DOM bindings for the tabs family: keyboard focus following on the
// tablist, scrolling the selected tab into view, selection indicator
// measurement via ResizeObserver, the panel's enter and exit, and the default
// reading-direction probe. Keeping these here rather than inside each adapter
// avoids duplicating focus/observer glue across all five frameworks.
//
// Internal module: not a public subpath.

import { beginEnter, whenSettled } from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { keepClosedPanelsHidden } from "./disclosure-panel";
import { layoutBox } from "./layout-box";
import type { LayoutBox } from "./layout-box";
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

interface TabsIndicatorOptions {
  readonly indicatorVariables?: boolean;
  readonly indicatorFollowHover?: boolean;
}

const hasDom = (): boolean => typeof HTMLElement !== "undefined";

/** The element `id` names, looked up from the tree `from` is in. */
function byId(from: Element, id: string): HTMLElement | null {
  const tree = from.getRootNode();
  const found =
    typeof ShadowRoot !== "undefined" && tree instanceof ShadowRoot
      ? tree.querySelector(`[id="${id.replace(/["\\]/g, "\\$&")}"]`)
      : from.ownerDocument.getElementById(id);
  return found instanceof HTMLElement ? found : null;
}

/** The tab `id` names, found from the element a keyboard or pointer event came from. */
export function tabElementFor(event: unknown, id: string): HTMLElement | null {
  if (!hasDom()) {
    return null;
  }
  const target = (event as { readonly target?: unknown } | null)?.target;
  return target instanceof Element ? byId(target, id) : null;
}

/** Whether the page hides the tab: `hidden`, `inert` or a style that hides it. */
export function tabHiddenByPage(el: HTMLElement | null): boolean {
  if (el === null) {
    return false;
  }
  if (el.closest("[inert]") !== null) {
    return true;
  }
  return typeof el.checkVisibility === "function"
    ? !el.checkVisibility({ visibilityProperty: true })
    : el.closest("[hidden]") !== null;
}

/** Whether the tab is rendered as a link, which activates and navigates itself. */
export function isLinkTab(el: HTMLElement | null): el is HTMLElement {
  return el !== null && el.matches("a[href]");
}

/**
 * Whether a press on a link tab opens it somewhere else, a new tab or window,
 * which leaves this page's selection alone.
 */
export function pressOpensElsewhere(event: unknown): boolean {
  if (!hasDom()) {
    return false;
  }
  const raw = event as {
    readonly target?: unknown;
    readonly metaKey?: boolean;
    readonly ctrlKey?: boolean;
    readonly shiftKey?: boolean;
    readonly button?: number;
  } | null;
  const target = raw?.target;
  if (!(target instanceof Element) || target.closest('[role="tab"]')?.matches("a[href]") !== true) {
    return false;
  }
  return raw?.metaKey === true || raw?.ctrlKey === true || raw?.shiftKey === true || raw?.button === 1;
}

/** Focuses the pressed tab: Safari does not focus a button on click, so the arrows would go nowhere. */
export function focusPressedTab(event: unknown): void {
  if (!hasDom()) {
    return;
  }
  // The event may be delegated, so the tab is found from the target.
  const target = (event as { readonly target?: unknown } | null)?.target;
  const tab = target instanceof Element ? target.closest<HTMLElement>('[role="tab"]') : null;
  if (tab !== null && tab.ownerDocument.activeElement !== tab) {
    tab.focus({ preventScroll: true });
  }
}

/**
 * The distance to scroll so a box `[start, start + size]` is all inside a
 * viewport `[scroll, scroll + client]`: the nearest edge wins, and a box that
 * is already inside keeps the current scroll.
 */
function scrollToShow(scroll: number, client: number, start: number, size: number): number {
  if (start < scroll) {
    return start;
  }
  if (start + size > scroll + client) {
    return Math.min(start, start + size - client);
  }
  return scroll;
}

/**
 * Scrolls a list that overflows so all of the tab is inside it. The page
 * itself never scrolls.
 */
function revealTab(list: HTMLElement, tab: HTMLElement): void {
  if (list.scrollWidth <= list.clientWidth && list.scrollHeight <= list.clientHeight) {
    return;
  }
  const rect = layoutBox(tab, list);
  // Right to left, scrollLeft runs from 0 at the right edge to negative, so the
  // distances are measured from the right.
  const rtl = getComputedStyle(list).direction === "rtl";
  const scrolled = scrollToShow(
    rtl ? -list.scrollLeft : list.scrollLeft,
    list.clientWidth,
    rtl ? list.clientWidth - rect.left - rect.width : rect.left,
    rect.width,
  );
  list.scrollLeft = rtl ? -scrolled : scrolled;
  list.scrollTop = scrollToShow(list.scrollTop, list.clientHeight, rect.top, rect.height);
}

const INDICATOR_VARIABLES = ["left", "right", "top", "bottom", "width", "height"] as const;

/** The tab under the pointer, per indicator, while it follows hover. */
const hoveredTabs = /* @__PURE__ */ new WeakMap<HTMLElement, () => HTMLElement | undefined>();

function writeIndicatorVariables(el: HTMLElement, box: LayoutBox | undefined): void {
  for (const name of INDICATOR_VARIABLES) {
    if (box === undefined) {
      el.style.removeProperty("--active-tab-" + name);
    } else {
      el.style.setProperty("--active-tab-" + name, box[name] + "px");
    }
  }
  el.toggleAttribute("data-visible", box !== undefined);
}

function measureTabsIndicator(
  list: HTMLElement,
  indicatorEl: HTMLElement,
  api: TabsIndicatorApi,
  options: TabsIndicatorOptions,
): void {
  list.style.position = "relative";
  const active = api.selectedValue();
  const selected = active === undefined ? null : byId(indicatorEl, api.tabId(active));
  if (options.indicatorVariables === true) {
    // A list an ancestor hides measures as an empty box. The last one stays,
    // so showing it again doesn't animate from nothing.
    if (typeof list.checkVisibility === "function" && !list.checkVisibility()) {
      return;
    }
    const hovered = hoveredTabs.get(indicatorEl)?.();
    const tab = hovered ?? (selected !== null && list.contains(selected) ? selected : undefined);
    writeIndicatorVariables(indicatorEl, tab === undefined ? undefined : layoutBox(tab, list));
    return;
  }
  const tab = selected !== null && list.contains(selected) ? selected : null;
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
 * Moves DOM focus to the tab the primitive just targeted via keyboard
 * navigation, and scrolls the selected or focused tab into view in a list that
 * overflows.
 */
export function bindTabsList<
  Options extends PrimitiveOptions & TabsIndicatorOptions,
  State extends TabsFocusState,
  Api extends TabsIndicatorApi,
>(
  listEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  let lastRequest = ctx.get().focusRequest;
  let lastSelected = ctx.api.selectedValue();
  const syncMountedIndicator = (): void => {
    const indicator = listEl.querySelector<HTMLElement>('[data-part="indicator"]');
    if (indicator !== null) {
      measureTabsIndicator(listEl, indicator, ctx.api, ctx.options());
    }
  };
  const reveal = (value: string): void => {
    const tab = byId(listEl, ctx.api.tabId(value));
    if (tab !== null && listEl.contains(tab)) {
      revealTab(listEl, tab);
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
        const target = byId(listEl, ctx.api.tabId(state.focused));
        if (target !== null && listEl.contains(target)) {
          target.focus();
          revealTab(listEl, target);
        }
      }
    }
    const selected = ctx.api.selectedValue();
    if (selected !== lastSelected) {
      lastSelected = selected;
      if (selected !== undefined) {
        reveal(selected);
      }
    }
    syncMountedIndicator();
  });
}

/**
 * Follows the tab under a mouse or pen, for an indicator with
 * `indicatorFollowHover`. Disabled tabs are passed over; leaving the list goes
 * back to the selected tab.
 */
function trackHover(
  indicatorEl: HTMLElement,
  enabled: () => boolean,
  onChange: () => void,
): { readonly listen: (list: HTMLElement | null) => void; readonly stop: () => void } {
  let hovered: HTMLElement | undefined;
  let listened: HTMLElement | undefined;
  const set = (tab: HTMLElement | undefined): void => {
    if (tab !== hovered) {
      hovered = tab;
      onChange();
    }
  };
  const over = (event: PointerEvent): void => {
    if (event.pointerType === "touch" || !enabled()) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const tab = target?.closest<HTMLElement>('[role="tab"]');
    if (
      tab !== null &&
      tab !== undefined &&
      listened?.contains(tab) === true &&
      !tab.matches('[disabled], [aria-disabled="true"]')
    ) {
      set(tab);
    }
  };
  const leave = (): void => set(undefined);
  const stop = (): void => {
    listened?.removeEventListener("pointerover", over);
    listened?.removeEventListener("pointerleave", leave);
    listened = undefined;
  };
  hoveredTabs.set(indicatorEl, () =>
    enabled() && hovered !== undefined && listened?.contains(hovered) === true ? hovered : undefined,
  );
  return {
    listen(list) {
      const next = list ?? undefined;
      if (next === listened) {
        return;
      }
      stop();
      hovered = undefined;
      next?.addEventListener("pointerover", over);
      next?.addEventListener("pointerleave", leave);
      listened = next;
    },
    stop,
  };
}

/**
 * Measures the active tab relative to its tablist and positions the indicator
 * element, re-measuring on state updates and tab/list resizes.
 *
 * With `indicatorVariables` the box is written as `--active-tab-left`, `-right`,
 * `-top`, `-bottom`, `-width` and `-height`, with `data-visible` while a tab is
 * covered; otherwise as the element's inline `left`, `top`, `width` and
 * `height`.
 */
export function bindTabsIndicator<
  Options extends PrimitiveOptions & TabsIndicatorOptions,
  State extends { readonly direction: string },
  Api extends TabsIndicatorApi,
>(
  indicatorEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  let disposed = false;
  let observer: ResizeObserver | undefined;
  const observed = new Set<Element>();
  let selected = ctx.api.selectedValue();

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
    measureTabsIndicator(list, indicatorEl, ctx.api, ctx.options());
  };

  const hover = trackHover(
    indicatorEl,
    () => ctx.options().indicatorFollowHover === true,
    measure,
  );

  // The watched set holds what it watches, so tabs that left leave it.
  const syncObserver = (): void => {
    const list = listOf();
    hover.listen(list);
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    observer ??= new ResizeObserver(() => measure());
    const targets = new Set<Element>(
      list === null ? [] : [list, ...list.querySelectorAll('[role="tab"]')],
    );
    for (const target of observed) {
      if (!targets.has(target)) {
        observed.delete(target);
        observer.unobserve(target);
      }
    }
    for (const target of targets) {
      if (!observed.has(target)) {
        observed.add(target);
        observer.observe(target);
      }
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

  const subscribe = ctx.subscribeFirst ?? ctx.subscribe;
  const unsubscribe = subscribe(() => {
    const next = ctx.api.selectedValue();
    if (next !== selected) {
      selected = next;
      // Ahead of the render, so styles that skip transitions while the
      // direction is "none" animate the first move too.
      indicatorEl.setAttribute("data-activation-direction", ctx.get().direction);
    }
    measure();
    syncObserver();
  });

  return () => {
    disposed = true;
    unsubscribe();
    hover.stop();
    hoveredTabs.delete(indicatorEl);
    observer?.disconnect();
    observer = undefined;
    observed.clear();
  };
}

const FOCUSABLE_INSIDE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

/** What {@link bindTabsPanel} asks of the primitive that owns the panel. */
export interface TabsPanelBindingOptions {
  /** Whether the panel's tab is selected now. */
  readonly isSelected: () => boolean;
  /** Whether the panel is still painted while it animates out. */
  readonly isExiting: () => boolean;
  /** Whether the selection has changed since the tabs were created; the first paint never animates. */
  readonly hasChanged: () => boolean;
  /** Runs `listener` before the renderer hears a state change. */
  readonly subscribe: (listener: () => void) => () => void;
  /** The exit finished, after any animation. */
  readonly settled: () => void;
}

/**
 * A tab panel's enter and exit, `data-starting-style` and `data-ending-style`
 * around them, and its tab stop: the panel is one only while nothing inside it
 * can take focus, so a panel that opens with a field doesn't add a stop before
 * it.
 */
export function bindTabsPanel(el: HTMLElement, options: TabsPanelBindingOptions): () => void {
  keepClosedPanelsHidden(el);

  const syncTabStop = (): void => {
    const holds = Array.from(el.querySelectorAll(FOCUSABLE_INSIDE)).some((node) => node !== el);
    if (holds && el.hasAttribute("tabindex")) {
      el.removeAttribute("tabindex");
    } else if (!holds && el.getAttribute("tabindex") !== "0") {
      el.setAttribute("tabindex", "0");
    }
  };
  syncTabStop();
  const contents =
    typeof MutationObserver === "undefined" ? undefined : new MutationObserver(syncTabStop);
  contents?.observe(el, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "disabled", "tabindex", "contenteditable", "type"],
  });

  // `stop` ends the running enter or exit and puts the attributes back, for a
  // panel that stays; `cancel` only drops its timers, for one leaving the page,
  // whose attributes nobody sees again.
  let stop: (() => void) | undefined;
  let cancel: (() => void) | undefined;
  let selected = options.isSelected();
  if (selected && options.hasChanged()) {
    stop = beginEnter(el);
  } else if (!selected && options.isExiting()) {
    // Mounted after its exit began: nothing was painted to animate out.
    queueMicrotask(options.settled);
  }

  // A panel on its way out takes no focus or clicks.
  const exit = (): void => {
    el.setAttribute("data-ending-style", "");
    const inert = !el.hasAttribute("inert");
    if (inert) {
      el.setAttribute("inert", "");
    }
    const reset = (): void => {
      el.removeAttribute("data-ending-style");
      if (inert) {
        el.removeAttribute("inert");
      }
    };
    let frame = 0;
    const view = el.ownerDocument.defaultView;
    const stopWaiting = whenSettled(el, () => {
      stop = undefined;
      options.settled();
      // A panel that leaves the page unmounts on the render the exit starts;
      // one kept mounted is hidden by then. The ending style goes two frames
      // later, so it never shows the open look in between, and never on an
      // element already gone.
      const later = (): void => {
        if (el.isConnected) {
          reset();
        }
      };
      if (view === null) {
        later();
      } else {
        frame = view.requestAnimationFrame(() => {
          frame = view.requestAnimationFrame(later);
        });
      }
      cancel = () => view?.cancelAnimationFrame(frame);
    });
    cancel = stopWaiting;
    stop = () => {
      stopWaiting();
      view?.cancelAnimationFrame(frame);
      reset();
    };
  };

  const unsubscribe = options.subscribe(() => {
    const now = options.isSelected();
    if (now === selected) {
      return;
    }
    selected = now;
    stop?.();
    stop = undefined;
    cancel = undefined;
    // Ahead of the render, for exit keyframes keyed on the selected state.
    el.toggleAttribute("data-selected", now);
    if (now) {
      stop = beginEnter(el);
    } else if (options.isExiting()) {
      exit();
    }
  });

  return () => {
    unsubscribe();
    contents?.disconnect();
    cancel?.();
  };
}
