// Radio group as a composable DOM behavior. The binding owns one-selection
// state, the roving tab stop, APG arrow/Home/End/Space semantics and radio ARIA.
// The host owns row markup, labels, descriptions, indicators and form carriers.
//
// @experimental — the shape may change in any minor release.

import { createInstanceId } from "../id";

/** Options for {@link bindRadioGroup}. */
export interface RadioGroupBindingOptions {
  /** Controlled selection, or a getter re-read by gestures and `refresh()`. Undefined means uncontrolled. */
  readonly value?: string | (() => string | undefined);
  /** Initial uncontrolled selection. Empty means no radio is checked. */
  readonly defaultValue?: string;
  /** Which arrow pair moves. Defaults to vertical. */
  readonly orientation?: "horizontal" | "vertical";
  /** Whether arrows wrap at the ends. Defaults to true. */
  readonly loop?: boolean;
  /** Disables the whole group. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Refuses selection changes while leaving focus movement intact. */
  readonly readOnly?: boolean | (() => boolean);
  /** Marks the group invalid. */
  readonly invalid?: boolean | (() => boolean);
  /** Selector for the group scope inside the root. Defaults to `[data-radio-group]`; the root itself is used when nothing matches. */
  readonly groupSelector?: string;
  /** Selector for radio controls. Defaults to `[data-radio]`. */
  readonly controlSelector?: string;
  /** Selector for clickable rows that contain one control. Defaults to `[data-radio-item]`. */
  readonly itemSelector?: string;
  /** Radio value. Defaults to the control or row `data-value`, then trimmed control text. */
  readonly valueFor?: (control: HTMLElement, index: number) => string;
  /** Host-disabled answer for a radio. Defaults to native disabled or the aria/data-disabled state present before this binding first writes the control. */
  readonly disabledFor?: (control: HTMLElement, index: number) => boolean;
  /** Reports selection requests, including controlled requests the binding did not apply. */
  readonly onChange?: (value: string) => void;
}

/** The handle a radio-group binding returns. */
export interface RadioGroupBinding {
  /** The selected value in effect, or "" when none. */
  value(): string;
  /** The value carrying the tab stop. */
  focusedValue(): string | undefined;
  /** Selects one enabled radio through the same path a click takes. */
  select(value: string): boolean;
  /** Replaces the uncontrolled selection without reporting a user gesture. Controlled hosts update `value` and call `refresh()`. */
  setValue(value: string): void;
  /** Moves DOM focus and the tab stop without selecting. */
  focus(value: string): boolean;
  /** Re-reads controlled state and host-rendered radios, then rewrites DOM facts. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

interface RadioControl {
  readonly element: HTMLElement;
  readonly value: string;
  readonly disabled: boolean;
}

const DEFAULT_GROUP_SELECTOR = "[data-radio-group]";
const DEFAULT_CONTROL_SELECTOR = "[data-radio]";
const DEFAULT_ITEM_SELECTOR = "[data-radio-item]";

function controlledValue(input: RadioGroupBindingOptions["value"]): string | undefined {
  return typeof input === "function" ? input() : input;
}

function defaultValueFor(control: HTMLElement, index: number, itemSelector: string): string {
  return control.getAttribute("data-value") ??
    control.closest(itemSelector)?.getAttribute("data-value") ??
    ((control.textContent ?? "").trim() || String(index));
}

/**
 * Binds one host-rendered radio group. A clickable row may wrap the control;
 * aria-checked, tabindex and keyboard ownership stay on the radio control.
 */
export function bindRadioGroup(container: HTMLElement, options: RadioGroupBindingOptions = {}): RadioGroupBinding {
  const orientation = options.orientation ?? "vertical";
  const loop = options.loop !== false;
  const groupSelector = options.groupSelector ?? DEFAULT_GROUP_SELECTOR;
  const controlSelector = options.controlSelector ?? DEFAULT_CONTROL_SELECTOR;
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const instanceId = createInstanceId("radio-group");
  const initiallyDisabled = new WeakMap<HTMLElement, boolean>();
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const readOnly = () => typeof options.readOnly === "function" ? options.readOnly() : options.readOnly === true;
  const invalid = () => typeof options.invalid === "function" ? options.invalid() : options.invalid === true;
  const controlled = () => controlledValue(options.value);
  let uncontrolled = controlled() ?? options.defaultValue ?? "";
  let focused: string | undefined;
  let wantsDomFocus = false;
  let disposed = false;

  const groupElement = (): HTMLElement => {
    if (container.matches(groupSelector)) return container;
    return container.querySelector<HTMLElement>(groupSelector) ?? container;
  };

  const elementDisabled = (element: HTMLElement, index: number): boolean => {
    if (options.disabledFor !== undefined) return options.disabledFor(element, index);
    if ((element as HTMLButtonElement).disabled === true || element.hasAttribute("data-radio-disabled")) return true;
    const seen = initiallyDisabled.get(element);
    if (seen !== undefined) return seen;
    const initial = element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
    initiallyDisabled.set(element, initial);
    return initial;
  };

  const controls = (): RadioControl[] => {
    const group = groupElement();
    return [...container.querySelectorAll<HTMLElement>(controlSelector)]
      .filter((element) => {
        const owner = element.closest(groupSelector);
        return owner === null ? group === container : owner === group;
      })
      .map((element, index) => ({
        element,
        value: options.valueFor?.(element, index) ?? defaultValueFor(element, index, itemSelector),
        disabled: elementDisabled(element, index),
      }));
  };

  const usableControls = () => disabled() ? [] : controls().filter((control) => !control.disabled);
  const value = () => controlled() ?? uncontrolled;

  const tabStop = (): string | undefined => {
    const usable = usableControls();
    return (usable.find((control) => control.value === focused) ??
      usable.find((control) => control.value === value()) ??
      usable[0])?.value;
  };

  function write(): void {
    const group = groupElement();
    const selected = value();
    const stop = tabStop();
    group.setAttribute("role", "radiogroup");
    group.setAttribute("data-orientation", orientation);
    group.toggleAttribute("data-disabled", disabled());
    group.toggleAttribute("data-readonly", readOnly());
    group.toggleAttribute("data-invalid", invalid());
    if (disabled()) group.setAttribute("aria-disabled", "true");
    else group.removeAttribute("aria-disabled");
    if (readOnly()) group.setAttribute("aria-readonly", "true");
    else group.removeAttribute("aria-readonly");
    if (invalid()) group.setAttribute("aria-invalid", "true");
    else group.removeAttribute("aria-invalid");

    for (const control of controls()) {
      const checked = control.value === selected && selected !== "";
      const isDisabled = disabled() || control.disabled;
      if (control.element.id === "") control.element.id = `${instanceId}-radio-${control.value}`;
      control.element.setAttribute("role", "radio");
      control.element.setAttribute("aria-checked", checked ? "true" : "false");
      control.element.setAttribute("tabindex", !isDisabled && control.value === stop ? "0" : "-1");
      control.element.setAttribute("data-state", checked ? "checked" : "unchecked");
      control.element.setAttribute("data-orientation", orientation);
      control.element.toggleAttribute("data-checked", checked);
      control.element.toggleAttribute("data-unchecked", !checked);
      if (isDisabled) {
        control.element.setAttribute("aria-disabled", "true");
        control.element.setAttribute("data-disabled", "");
      } else {
        control.element.removeAttribute("aria-disabled");
        control.element.removeAttribute("data-disabled");
      }
      if (readOnly()) {
        control.element.setAttribute("aria-readonly", "true");
        control.element.setAttribute("data-readonly", "");
      } else {
        control.element.removeAttribute("aria-readonly");
        control.element.removeAttribute("data-readonly");
      }
      if (invalid()) {
        control.element.setAttribute("aria-invalid", "true");
        control.element.setAttribute("data-invalid", "");
      } else {
        control.element.removeAttribute("aria-invalid");
        control.element.removeAttribute("data-invalid");
      }
      const row = control.element.closest<HTMLElement>(itemSelector);
      if (row !== null && group.contains(row)) {
        row.setAttribute("data-state", checked ? "checked" : "unchecked");
        row.toggleAttribute("data-disabled", isDisabled);
      }
    }
  }

  function controlForEvent(target: Element): HTMLElement | null {
    const direct = target.closest<HTMLElement>(controlSelector);
    if (direct !== null && container.contains(direct)) return direct;
    const row = target.closest<HTMLElement>(itemSelector);
    const nested = row?.querySelector<HTMLElement>(controlSelector) ?? null;
    return nested !== null && container.contains(nested) ? nested : null;
  }

  function restoreFocus(): void {
    if (!wantsDomFocus) return;
    const valueAtStop = tabStop();
    const element = controls().find((control) => control.value === valueAtStop)?.element;
    if (element === undefined || element.ownerDocument.activeElement === element) return;
    const active = element.ownerDocument.activeElement;
    if (active === element.ownerDocument.body || (active instanceof Node && container.contains(active))) {
      element.focus();
    }
  }

  function requestSelect(valueAt: string): boolean {
    if (disposed || disabled()) return false;
    const control = controls().find((entry) => entry.value === valueAt);
    if (control === undefined || control.disabled) return false;
    focused = valueAt;
    if (readOnly()) {
      write();
      return false;
    }
    const before = value();
    if (controlled() === undefined) uncontrolled = valueAt;
    write();
    if (before !== valueAt) options.onChange?.(valueAt);
    return true;
  }

  function moveFocus(valueAt: string): boolean {
    const control = controls().find((entry) => entry.value === valueAt);
    if (control === undefined || disabled() || control.disabled) return false;
    focused = valueAt;
    wantsDomFocus = true;
    write();
    control.element.focus();
    return true;
  }

  function step(direction: 1 | -1): void {
    if (disabled()) return;
    const usable = usableControls();
    if (usable.length === 0) return;
    const stop = tabStop();
    const index = usable.findIndex((control) => control.value === stop);
    let nextIndex = index === -1 ? (direction === 1 ? 0 : usable.length - 1) : index + direction;
    if (nextIndex < 0) nextIndex = loop ? usable.length - 1 : 0;
    if (nextIndex >= usable.length) nextIndex = loop ? 0 : usable.length - 1;
    const target = usable[nextIndex];
    if (target === undefined) return;
    if (readOnly()) moveFocus(target.value);
    else {
      requestSelect(target.value);
      moveFocus(target.value);
    }
  }

  const onClick = (event: MouseEvent): void => {
    if (disposed) return;
    const target = event.target instanceof Element ? event.target : undefined;
    if (target === undefined) return;
    const element = controlForEvent(target);
    if (element === null || !container.contains(element)) return;
    const control = controls().find((entry) => entry.element === element);
    if (control === undefined) return;
    if (disabled() || control.disabled) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    focused = control.value;
    wantsDomFocus = true;
    requestSelect(control.value);
    control.element.focus();
  };

  const rtl = (): boolean => {
    const group = groupElement();
    const direction = group.ownerDocument.defaultView?.getComputedStyle(group).direction;
    if (direction === "rtl" || direction === "ltr") return direction === "rtl";
    return group.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (disposed || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(controlSelector) ?? null;
    if (element === null || !container.contains(element)) return;
    const control = controls().find((entry) => entry.element === element);
    if (control === undefined || disabled() || control.disabled) return;

    const horizontal = orientation === "horizontal";
    const isRtl = horizontal && rtl();
    let handled = true;
    if (event.key === "ArrowRight" && horizontal) step(isRtl ? -1 : 1);
    else if (event.key === "ArrowLeft" && horizontal) step(isRtl ? 1 : -1);
    else if (event.key === "ArrowDown" && !horizontal) step(1);
    else if (event.key === "ArrowUp" && !horizontal) step(-1);
    else if (event.key === "Home") {
      const first = usableControls()[0];
      if (first !== undefined) moveFocus(first.value);
    } else if (event.key === "End") {
      const usable = usableControls();
      const last = usable[usable.length - 1];
      if (last !== undefined) moveFocus(last.value);
    } else if (event.key === " " || event.key === "Spacebar") {
      const current = tabStop();
      if (current !== undefined) requestSelect(current);
    } else {
      handled = false;
    }
    if (handled) event.preventDefault();
  };

  const onFocusIn = (event: FocusEvent): void => {
    if (disposed) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(controlSelector) ?? null;
    if (element === null || !container.contains(element)) return;
    const control = controls().find((entry) => entry.element === element);
    if (control === undefined || disabled() || control.disabled) return;
    focused = control.value;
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
  write();

  return {
    value,
    focusedValue() {
      return tabStop();
    },
    select(valueAt) {
      return requestSelect(valueAt);
    },
    setValue(valueAt) {
      if (controlled() !== undefined) return;
      uncontrolled = valueAt;
      write();
    },
    focus(valueAt) {
      return moveFocus(valueAt);
    },
    refresh() {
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
