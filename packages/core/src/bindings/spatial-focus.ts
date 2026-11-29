// Geometric arrow navigation for irregular layouts. Roving focus walks reading
// order and grid focus walks rows/columns; this binding answers the remaining
// case: which visible item is nearest in the direction pressed. It owns only
// key input, the one tab stop and focus tracking. Measurement happens at key
// time because layout, not a cached model, is the truth.
//
// @experimental — the shape may change in any minor release.

import { spatialNearest } from "../foundation/focus/spatial";

/** Options for {@link bindSpatialFocus}. */
export interface SpatialFocusOptions {
  readonly itemSelector: string;
  /** Items the host blocks. Defaults to aria-disabled/disabled. */
  readonly isDisabled?: (element: HTMLElement) => boolean;
  /** Called after focus moves or is claimed by press. */
  readonly onFocus?: (element: HTMLElement) => void;
}

/** Spatial focus binding. */
export interface SpatialFocusBinding {
  refresh(): void;
  dispose(): void;
}

type Direction = "left" | "right" | "up" | "down";

const KEYS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

function center(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Binds geometric arrow navigation to one irregular collection. */
export function bindSpatialFocus(container: HTMLElement, options: SpatialFocusOptions): SpatialFocusBinding {
  const disabled = options.isDisabled ?? ((element: HTMLElement) =>
    element.getAttribute("aria-disabled") === "true" || (element as HTMLButtonElement).disabled === true);
  let active: HTMLElement | undefined;
  let disposed = false;

  const items = () => [...container.querySelectorAll<HTMLElement>(options.itemSelector)].filter((item) => !disabled(item));
  const syncTabStops = () => {
    for (const item of items()) item.tabIndex = item === active ? 0 : -1;
  };
  const nearest = (direction: Direction): HTMLElement | undefined => {
    if (active === undefined) return items()[0];
    const fromBox = active.getBoundingClientRect();
    const from = center(fromBox);
    const available = items();
    const choice = spatialNearest(from, available.map((element) => center(element.getBoundingClientRect())), direction);
    return choice === -1 ? undefined : available[choice];
  };
  const focus = (element: HTMLElement | undefined) => {
    if (element === undefined) return;
    active = element;
    syncTabStops();
    if (element.ownerDocument.activeElement !== element) element.focus();
    options.onFocus?.(element);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const direction = KEYS[event.key];
    if (direction === undefined) return;
    const target = nearest(direction);
    if (target !== undefined) {
      event.preventDefault();
      focus(target);
    }
  };
  const onFocusIn = (event: FocusEvent) => {
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>(options.itemSelector) : null;
    if (item !== null && container.contains(item) && !disabled(item)) {
      active = item;
      syncTabStops();
    }
  };
  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("focusin", onFocusIn);
  refresh();
  function refresh(): void {
    const available = items();
    if (active !== undefined && (!available.includes(active) || !active.isConnected)) active = undefined;
    if (active === undefined) active = available[0];
    syncTabStops();
  }
  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("focusin", onFocusIn);
    },
  };
}
