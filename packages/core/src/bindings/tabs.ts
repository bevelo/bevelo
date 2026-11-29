// Tabs as a composable DOM behavior. The binding owns selection, one tab stop,
// APG arrow/Home/End movement, automatic/manual activation and tab/panel ARIA.
// The host owns the markup, panel content, whether inactive panels stay mounted
// and any visual indicator measurement.
//
// @experimental — the shape may change in any minor release.

import { createInstanceId } from "../id";

/** Options for {@link bindTabs}. */
export interface TabsBindingOptions {
  /** Controlled selected value, or a getter re-read by gestures and `refresh()`. Undefined means uncontrolled. */
  readonly value?: string | (() => string | undefined);
  /** Initial uncontrolled selected value. An unknown or empty value falls back to the first enabled tab. */
  readonly defaultValue?: string;
  /** Axis of the tablist. Defaults to horizontal. */
  readonly orientation?: "horizontal" | "vertical";
  /** Whether arrows select immediately or wait for Enter/Space. Defaults to automatic. */
  readonly activationMode?: "automatic" | "manual";
  /** Disables the whole tablist. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Selector for the tablist inside the root. Defaults to `[data-tabs-list]`; the root itself is used when nothing matches. */
  readonly listSelector?: string;
  /** Selector for tabs. Defaults to `[data-tabs-tab]`. */
  readonly tabSelector?: string;
  /** Selector for panels. Defaults to `[data-tabs-panel]`. */
  readonly panelSelector?: string;
  /** Tab value. Defaults to `data-value`, then trimmed text. */
  readonly valueFor?: (tab: HTMLElement, index: number) => string;
  /** Panel value. Defaults to `data-value`, then the tab value at the same index. */
  readonly panelValueFor?: (panel: HTMLElement, index: number, tabs: readonly string[]) => string;
  /** Host-disabled answer for a tab. Defaults to native disabled or the aria/data-disabled state present before this binding first writes the element. */
  readonly disabledFor?: (tab: HTMLElement, index: number) => boolean;
  /** Reports selection requests, including controlled requests the binding did not apply. */
  readonly onChange?: (value: string) => void;
}

/** The handle a tabs binding returns. */
export interface TabsBinding {
  /** The selected value, or undefined when a controlled value names no enabled tab. */
  selectedValue(): string | undefined;
  /** The value carrying the tab stop. */
  focusedValue(): string | undefined;
  /** Selects one enabled tab through the same path a click takes. */
  select(value: string): boolean;
  /** Replaces the uncontrolled selection without reporting a user gesture. Controlled hosts update `value` and call `refresh()`. */
  setValue(value: string): void;
  /** Moves DOM focus and the tab stop to one enabled tab without selecting it. */
  focus(value: string): boolean;
  /** Re-reads controlled state and host-rendered tabs/panels, then rewrites DOM facts. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

interface TabsItem {
  readonly element: HTMLElement;
  readonly value: string;
  readonly disabled: boolean;
}

interface TabsPanel {
  readonly element: HTMLElement;
  readonly value: string;
}

type ActivationDirection = "none" | "left" | "right" | "up" | "down";

const DEFAULT_LIST_SELECTOR = "[data-tabs-list]";
const DEFAULT_TAB_SELECTOR = "[data-tabs-tab]";
const DEFAULT_PANEL_SELECTOR = "[data-tabs-panel]";

function controlledValue(input: TabsBindingOptions["value"]): string | undefined {
  return typeof input === "function" ? input() : input;
}

function defaultValueFor(element: HTMLElement, index: number): string {
  return element.getAttribute("data-value") ?? ((element.textContent ?? "").trim() || String(index));
}

/** Direction of the selection movement, in the tablist's axis. */
function directionOf(
  orientation: "horizontal" | "vertical",
  values: readonly string[],
  from: string | undefined,
  to: string | undefined,
  rtl: boolean,
): ActivationDirection {
  if (from === undefined || to === undefined || from === to) return "none";
  const start = values.indexOf(from);
  const end = values.indexOf(to);
  if (start === -1 || end === -1 || start === end) return "none";
  const forward = end > start;
  if (orientation === "vertical") return forward ? "down" : "up";
  return (rtl ? !forward : forward) ? "right" : "left";
}

/**
 * Binds host-rendered tabs. Panels are matched by value and may be unmounted by
 * the host; `aria-controls` is written only while the panel element exists.
 */
export function bindTabs(container: HTMLElement, options: TabsBindingOptions = {}): TabsBinding {
  const orientation = options.orientation ?? "horizontal";
  const activationMode = options.activationMode ?? "automatic";
  const listSelector = options.listSelector ?? DEFAULT_LIST_SELECTOR;
  const tabSelector = options.tabSelector ?? DEFAULT_TAB_SELECTOR;
  const panelSelector = options.panelSelector ?? DEFAULT_PANEL_SELECTOR;
  const instanceId = createInstanceId("tabs");
  const initiallyDisabled = new WeakMap<HTMLElement, boolean>();
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const controlled = () => controlledValue(options.value);
  let uncontrolled = controlled() ?? options.defaultValue ?? "";
  let focused: string | undefined;
  let wantsDomFocus = false;
  let direction: ActivationDirection = "none";
  let previous: string | undefined;
  let disposed = false;

  const listElement = (): HTMLElement => {
    if (container.matches(listSelector)) return container;
    return container.querySelector<HTMLElement>(listSelector) ?? container;
  };

  const elementDisabled = (element: HTMLElement, index: number): boolean => {
    if (options.disabledFor !== undefined) return options.disabledFor(element, index);
    if ((element as HTMLButtonElement).disabled === true || element.hasAttribute("data-tabs-disabled")) return true;
    const seen = initiallyDisabled.get(element);
    if (seen !== undefined) return seen;
    const initial = element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
    initiallyDisabled.set(element, initial);
    return initial;
  };

  const tabs = (): TabsItem[] => {
    const list = listElement();
    return [...container.querySelectorAll<HTMLElement>(tabSelector)]
      .filter((element) => {
        const owner = element.closest(listSelector);
        return owner === null ? list === container : owner === list;
      })
      .map((element, index) => ({
        element,
        value: (options.valueFor ?? defaultValueFor)(element, index),
        disabled: elementDisabled(element, index),
      }));
  };

  const panels = (): TabsPanel[] => {
    const values = tabs().map((tab) => tab.value);
    return [...container.querySelectorAll<HTMLElement>(panelSelector)]
      .filter((element) => {
        const owner = element.parentElement?.closest(panelSelector);
        return owner == null || !container.contains(owner);
      })
      .map((element, index) => ({
        element,
        value: options.panelValueFor?.(element, index, values) ?? element.getAttribute("data-value") ?? values[index] ?? String(index),
      }));
  };

  const enabledTabs = () => disabled() ? [] : tabs().filter((tab) => !tab.disabled);

  const selectedValue = (): string | undefined => {
    const wanted = controlled() ?? uncontrolled;
    const match = tabs().find((tab) => tab.value === wanted && !tab.disabled);
    if (match !== undefined && !disabled()) return match.value;
    if (controlled() !== undefined) return undefined;
    return enabledTabs()[0]?.value;
  };

  const tabStop = (): string | undefined => {
    const enabled = enabledTabs();
    return (enabled.find((tab) => tab.value === focused) ??
      enabled.find((tab) => tab.value === selectedValue()) ??
      enabled[0])?.value;
  };

  function ensureIds(tab: TabsItem, panel: TabsPanel | undefined): void {
    if (tab.element.id === "") tab.element.id = `${instanceId}-tab-${tab.value}`;
    if (panel !== undefined && panel.element.id === "") panel.element.id = `${instanceId}-panel-${tab.value}`;
  }

  function syncSelectionDirection(): void {
    const selected = selectedValue();
    if (selected === previous) return;
    direction = directionOf(orientation, tabs().map((entry) => entry.value), previous, selected, false);
    previous = selected;
  }

  function write(): void {
    const list = listElement();
    const selected = selectedValue();
    const stop = tabStop();
    const panelByValue = new Map(panels().map((panel) => [panel.value, panel]));
    list.setAttribute("role", "tablist");
    list.setAttribute("data-orientation", orientation);
    list.setAttribute("data-activation-direction", direction);
    if (orientation === "vertical") list.setAttribute("aria-orientation", "vertical");
    else list.removeAttribute("aria-orientation");
    container.setAttribute("data-orientation", orientation);
    container.setAttribute("data-activation-direction", direction);
    container.toggleAttribute("data-disabled", disabled());

    for (const [index, tab] of tabs().entries()) {
      const panel = panelByValue.get(tab.value);
      ensureIds(tab, panel);
      const isSelected = tab.value === selected;
      const isDisabled = disabled() || tab.disabled;
      if (tab.element instanceof HTMLButtonElement && !tab.element.hasAttribute("type")) tab.element.type = "button";
      tab.element.setAttribute("role", "tab");
      tab.element.setAttribute("aria-selected", isSelected ? "true" : "false");
      tab.element.setAttribute("tabindex", tab.value === stop ? "0" : "-1");
      tab.element.setAttribute("data-state", isSelected ? "active" : "inactive");
      tab.element.setAttribute("data-orientation", orientation);
      tab.element.setAttribute("data-activation-direction", direction);
      if (panel !== undefined) tab.element.setAttribute("aria-controls", panel.element.id);
      else tab.element.removeAttribute("aria-controls");
      if (isDisabled) {
        tab.element.setAttribute("aria-disabled", "true");
        tab.element.setAttribute("data-disabled", "");
      } else {
        tab.element.removeAttribute("aria-disabled");
        tab.element.removeAttribute("data-disabled");
      }
      void index;
    }

    for (const panel of panels()) {
      const tab = tabs().find((candidate) => candidate.value === panel.value);
      if (tab !== undefined) ensureIds(tab, panel);
      const isSelected = panel.value === selected;
      panel.element.setAttribute("role", "tabpanel");
      panel.element.setAttribute("tabindex", "0");
      panel.element.setAttribute("data-state", isSelected ? "active" : "inactive");
      panel.element.setAttribute("data-orientation", orientation);
      panel.element.setAttribute("data-activation-direction", direction);
      panel.element.toggleAttribute("hidden", !isSelected);
      if (tab !== undefined) panel.element.setAttribute("aria-labelledby", tab.element.id);
    }
  }

  function restoreFocus(): void {
    if (!wantsDomFocus) return;
    const value = tabStop();
    const element = tabs().find((tab) => tab.value === value)?.element;
    if (element === undefined || element.ownerDocument.activeElement === element) return;
    const active = element.ownerDocument.activeElement;
    if (active === element.ownerDocument.body || (active instanceof Node && container.contains(active))) {
      element.focus();
    }
  }

  function requestSelect(value: string, rtl = false): boolean {
    if (disposed || disabled()) return false;
    const tab = tabs().find((entry) => entry.value === value);
    if (tab === undefined || tab.disabled) return false;
    const before = selectedValue();
    focused = value;
    if (controlled() === undefined) uncontrolled = value;
    if (before !== value) {
      direction = directionOf(orientation, tabs().map((entry) => entry.value), before, value, rtl);
      previous = value;
      write();
      options.onChange?.(value);
    } else {
      write();
    }
    return true;
  }

  function moveFocus(value: string, select: boolean, rtl: boolean): boolean {
    const tab = tabs().find((entry) => entry.value === value);
    if (tab === undefined || disabled() || tab.disabled) return false;
    focused = value;
    wantsDomFocus = true;
    if (select) requestSelect(value, rtl);
    else write();
    tab.element.focus();
    return true;
  }

  const onClick = (event: MouseEvent): void => {
    if (disposed) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(tabSelector);
    if (element == null || !container.contains(element)) return;
    const tab = tabs().find((entry) => entry.element === element);
    if (tab === undefined) return;
    if (disabled() || tab.disabled) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    focused = tab.value;
    wantsDomFocus = true;
    requestSelect(tab.value);
  };

  const rtl = (): boolean => {
    const list = listElement();
    const direction = list.ownerDocument.defaultView?.getComputedStyle(list).direction;
    if (direction === "rtl" || direction === "ltr") return direction === "rtl";
    return list.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (disposed || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(tabSelector);
    if (element == null || !container.contains(element)) return;
    const tab = tabs().find((entry) => entry.element === element);
    if (tab === undefined || disabled() || tab.disabled) return;

    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      requestSelect(tab.value);
      return;
    }

    const enabled = enabledTabs();
    const index = enabled.findIndex((entry) => entry.value === tab.value);
    if (index === -1 || enabled.length === 0) return;
    const horizontal = orientation === "horizontal";
    const isRtl = horizontal && rtl();
    const nextKey = horizontal ? (isRtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
    const previousKey = horizontal ? (isRtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
    let targetTab: TabsItem | undefined;
    if (event.key === nextKey) targetTab = enabled[(index + 1) % enabled.length];
    else if (event.key === previousKey) targetTab = enabled[(index - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") targetTab = enabled[0];
    else if (event.key === "End") targetTab = enabled[enabled.length - 1];
    if (targetTab === undefined) return;
    event.preventDefault();
    moveFocus(targetTab.value, activationMode === "automatic", isRtl);
  };

  const onFocusIn = (event: FocusEvent): void => {
    if (disposed) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(tabSelector);
    if (element == null || !container.contains(element)) return;
    const tab = tabs().find((entry) => entry.element === element);
    if (tab === undefined || disabled() || tab.disabled) return;
    focused = tab.value;
    wantsDomFocus = true;
    write();
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (!(event.target instanceof Element) || !container.contains(event.target)) return;
    const next = event.relatedTarget;
    if (next instanceof Node && container.contains(next)) return;
    if (next !== null || event.target.isConnected) wantsDomFocus = false;
  };

  container.addEventListener("click", onClick, true);
  container.addEventListener("keydown", onKeydown);
  container.addEventListener("focusin", onFocusIn);
  container.addEventListener("focusout", onFocusOut);
  previous = selectedValue();
  write();

  return {
    selectedValue,
    focusedValue() {
      return tabStop();
    },
    select(value) {
      return requestSelect(value);
    },
    setValue(value) {
      if (controlled() !== undefined) return;
      uncontrolled = value;
      syncSelectionDirection();
      write();
    },
    focus(value) {
      return moveFocus(value, false, false);
    },
    refresh() {
      syncSelectionDirection();
      write();
      restoreFocus();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener("click", onClick, true);
      container.removeEventListener("keydown", onKeydown);
      container.removeEventListener("focusin", onFocusIn);
      container.removeEventListener("focusout", onFocusOut);
    },
  };
}
