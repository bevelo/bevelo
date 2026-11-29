// A listbox as a composable DOM behavior. The foundation decides where keys
// move, what typing matches and what selection becomes; this binding owns the
// DOM facts those decisions need: one tab stop on the container,
// aria-activedescendant, row state attributes, click delegation and the typeahead
// buffer. Rows are the host's markup and rendering.
//
// @experimental — the shape may change in any minor release.

import {
  enabledIds,
  extendSelection,
  firstEnabledId,
  lastEnabledId,
  listIntent,
  moveTarget,
  rowIndex,
  selectAllIn,
  selectRow,
  selectionOf,
  toggleRow,
  typeaheadStep,
} from "../foundation/lists";
import type { Selection, TypeaheadRow } from "../foundation/lists";
import { createInstanceId } from "../id";

/** Options for {@link bindListbox}. */
export interface ListboxBindingOptions {
  /** Selector for rows. Defaults to `[role="option"]` descendants. */
  readonly itemSelector?: string;
  /** Row value. Defaults to `data-value`, then trimmed text. */
  readonly valueFor?: (item: HTMLElement, index: number) => string;
  /** Typeahead text. Defaults to `aria-label`, then trimmed text. */
  readonly labelFor?: (item: HTMLElement, index: number) => string | undefined;
  /** Whether more than one row can be selected. */
  readonly multiple?: boolean;
  /** Disables keys, clicks and the tab stop. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Controlled selection, or a getter re-read by `refresh()`. Undefined means uncontrolled. */
  readonly value?: string | readonly string[] | null | (() => string | readonly string[] | null | undefined);
  /** Initial uncontrolled selection. */
  readonly defaultValue?: string | readonly string[] | null;
  /** Reports selection gestures: one value in single mode, all values in multiple mode. */
  readonly onChange?: (value: string | string[] | undefined) => void;
  /** Accessible name written as `aria-label` when the host does not label the element another way. */
  readonly label?: string;
  /** Whether keyboard movement scrolls the active row into view. Defaults to true. */
  readonly scrollActive?: boolean;
  /**
   * Element that owns focus and receives `aria-activedescendant`, like a combobox input.
   * When supplied, the listbox itself leaves the tab order and row clicks do not focus it.
   */
  readonly focusOwner?: HTMLElement;
}

/** The handle a listbox binding returns. */
export interface ListboxBinding {
  /** Current selection values in the order they were chosen. */
  values(): string[];
  /** First selected value, or undefined. */
  value(): string | undefined;
  /** The value `aria-activedescendant` currently names. */
  activeValue(): string | undefined;
  /** The DOM id `aria-activedescendant` currently names. */
  activeId(): string | undefined;
  /** Current selection object, including the range anchor. */
  selection(): Selection;
  /** Replaces the uncontrolled selection without reporting it as a user gesture. Controlled hosts update their value and call `refresh()`. */
  setSelection(selection: Selection): void;
  /** First enabled row value, or undefined when every row is disabled or absent. */
  firstEnabled(): string | undefined;
  /** Last enabled row value, or undefined when every row is disabled or absent. */
  lastEnabled(): string | undefined;
  /** Moves the highlight without selecting. */
  setActive(value: string | undefined): void;
  /** Selects or toggles one value through the same path activation takes. */
  select(value: string): void;
  /**
   * Handles one keydown and answers whether the listbox claimed it. The same
   * path backs the container listener; hosts that keep focus in a combobox
   * input may forward navigation keys without moving DOM focus into the list.
   */
  keydown(event: KeyboardEvent): boolean;
  /** Re-reads rows after the host renders or reorders them, then rewrites the DOM facts. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

interface ListboxRow {
  readonly element: HTMLElement;
  readonly value: string;
  readonly label: string | undefined;
  readonly disabled: boolean;
}

function valuesOf(value: string | readonly string[] | null | undefined): readonly string[] {
  if (value === undefined || value === null) return [];
  return typeof value === "string" ? [value] : value;
}

function isDisabled(element: HTMLElement): boolean {
  return element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
}

function defaultValueFor(item: HTMLElement, index: number): string {
  return item.getAttribute("data-value") ?? ((item.textContent ?? "").trim() || String(index));
}

function defaultLabelFor(item: HTMLElement): string | undefined {
  return item.getAttribute("aria-label") ?? ((item.textContent ?? "").trim() || undefined);
}

/**
 * Binds a host-rendered listbox. Unlike roving focus, DOM focus stays on the
 * container and the active row is announced through `aria-activedescendant`;
 * use this when rows are options rather than interactive controls of their own.
 */
export function bindListbox(container: HTMLElement, options: ListboxBindingOptions = {}): ListboxBinding {
  const multiple = options.multiple === true;
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const instanceId = createInstanceId("listbox");
  const controlledInput = () => typeof options.value === "function" ? options.value() : options.value;
  const controlled = () => controlledInput() !== undefined;
  const controlledIds = () => valuesOf(controlledInput());
  const initialInput = controlledInput();
  let selection: Selection = selectionOf(valuesOf(initialInput === undefined ? options.defaultValue : initialInput));
  let active: string | undefined;
  let typed = "";

  const currentSelection = (): Selection => {
    if (controlled()) {
      selection = { ids: controlledIds(), anchor: selection.anchor };
    }
    return selection;
  };

  const rows = (): ListboxRow[] => {
    const found = options.itemSelector === undefined
      ? container.querySelectorAll('[role="option"]')
      : container.querySelectorAll(options.itemSelector);
    return [...found]
      .filter((element): element is HTMLElement => element instanceof HTMLElement)
      .map((element, index) => {
        const value = (options.valueFor ?? defaultValueFor)(element, index);
        const label = (options.labelFor ?? defaultLabelFor)(element, index);
        return { element, value, label, disabled: isDisabled(element) };
      });
  };

  const navigable = (): TypeaheadRow[] => rows().map((row) => ({
    id: row.value,
    disabled: row.disabled,
    ...(row.label === undefined ? {} : { label: row.label }),
  }));

  const validActive = (): string | null => {
    if (active === undefined) return null;
    const rowsNow = rows();
    const index = rowIndex(rowsNow.map((row) => ({ id: row.value })), active);
    if (index < 0 || rowsNow[index]?.disabled === true) return null;
    return active;
  };

  const rowFor = (value: string | null | undefined): ListboxRow | undefined =>
    value === null || value === undefined ? undefined : rows().find((row) => row.value === value);

  const scrollRow = (row: ListboxRow | undefined): void => {
    if (options.scrollActive === false || row === undefined) return;
    const scrollIntoView = row.element.scrollIntoView;
    if (typeof scrollIntoView === "function") {
      scrollIntoView.call(row.element, { block: "nearest" });
    }
  };

  const write = (): void => {
    currentSelection();
    const rowsNow = rows();
    const activeNow = validActive();
    const chosen = new Set(selection.ids);
    container.setAttribute("role", "listbox");
    container.setAttribute("tabindex", options.focusOwner !== undefined || disabled() ? "-1" : "0");
    container.setAttribute("aria-multiselectable", multiple ? "true" : "false");
    if (disabled()) {
      container.setAttribute("aria-disabled", "true");
      container.setAttribute("data-disabled", "");
    } else {
      container.removeAttribute("aria-disabled");
      container.removeAttribute("data-disabled");
    }
    if (options.label !== undefined && options.label !== "") {
      container.setAttribute("aria-label", options.label);
    }
    if (multiple) {
      container.setAttribute("data-multiple", "");
    } else {
      container.removeAttribute("data-multiple");
    }
    if (selection.ids.length === 0) {
      container.removeAttribute("data-value");
    } else {
      container.setAttribute("data-value", selection.ids.join(" "));
    }

    let activeId: string | undefined;
    rowsNow.forEach((row, index) => {
      if (row.element.id === "") {
        row.element.id = row.value === "" ? `${instanceId}-option-${index}` : `${instanceId}-option-${encodeURIComponent(row.value)}`;
      }
      row.element.setAttribute("role", "option");
      row.element.setAttribute("aria-selected", chosen.has(row.value) ? "true" : "false");
      if (row.disabled) {
        row.element.setAttribute("aria-disabled", "true");
        row.element.setAttribute("data-disabled", "");
      } else {
        row.element.removeAttribute("aria-disabled");
        row.element.removeAttribute("data-disabled");
      }
      row.element.setAttribute("data-value", row.value);
      const selected = chosen.has(row.value);
      const isActive = activeNow === row.value;
      row.element.toggleAttribute("data-selected", selected);
      row.element.toggleAttribute("data-active", isActive);
      row.element.toggleAttribute("data-highlighted", isActive);
      row.element.setAttribute("data-state", row.disabled ? "disabled" : selected ? "selected" : "idle");
      if (isActive) activeId = row.element.id;
    });
    const activeTarget = options.focusOwner ?? container;
    if (options.focusOwner !== undefined) {
      container.removeAttribute("aria-activedescendant");
    }
    if (activeId === undefined) {
      activeTarget.removeAttribute("aria-activedescendant");
    } else {
      activeTarget.setAttribute("aria-activedescendant", activeId);
    }
  };

  const commitActive = (value: string | undefined, scroll = true): void => {
    active = value;
    write();
    if (scroll) scrollRow(rowFor(value));
  };

  const report = (next: Selection): void => {
    selection = next;
    write();
    if (multiple) {
      options.onChange?.([...next.ids]);
    } else {
      options.onChange?.(next.ids[0]);
    }
  };

  const choose = (value: string): void => {
    if (disabled()) return;
    const row = rowFor(value);
    if (row === undefined || row.disabled) return;
    const now = currentSelection();
    if (multiple) {
      report(toggleRow(now, value));
      return;
    }
    if (now.ids.length === 1 && now.ids[0] === value) return;
    report(selectRow(now, value, "single"));
  };

  const pressRow = (row: ListboxRow, event: MouseEvent): void => {
    const now = currentSelection();
    if (multiple && event.shiftKey && now.anchor !== null) {
      const order = rows().filter((candidate) => !candidate.disabled).map((candidate) => candidate.value);
      report(extendSelection(now, order, row.value));
      return;
    }
    choose(row.value);
  };

  const keydown = (event: KeyboardEvent): boolean => {
    if (disabled() || event.defaultPrevented || event.isComposing) return false;
    if ((event.ctrlKey || event.metaKey) && (event.key === "a" || event.key === "A") && multiple) {
      const rowsNow = rows();
      const now = currentSelection();
      const next = selectAllIn(now, enabledIds(rowsNow.map((row) => ({ id: row.value, disabled: row.disabled }))));
      const unchanged = next.ids.length === now.ids.length && next.ids.every((id, index) => id === now.ids[index]);
      event.preventDefault();
      if (!unchanged) {
        report(next);
      }
      return true;
    }

    const intent = listIntent(event);
    if (intent === undefined) {
      typed = "";
      return false;
    }
    const rowsNow = navigable();
    const from = validActive();

    if (intent.kind === "type") {
      const step = typeaheadStep(rowsNow, from, typed, intent.text);
      typed = step.buffer;
      if (!step.claimed) return false;
      event.preventDefault();
      commitActive(step.target ?? undefined);
      return true;
    }

    event.preventDefault();
    typed = "";
    if (intent.kind === "activate") {
      if (from !== null) choose(from);
      return true;
    }
    commitActive(moveTarget(rowsNow, from, intent.step, { wrap: false }) ?? undefined);
    return true;
  };

  const onKeydown = (event: KeyboardEvent): void => {
    keydown(event);
  };
  const onClick = (event: MouseEvent): void => {
    if (disabled() || event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target === null) return;
    const row = rows().find((candidate) => candidate.element === target || candidate.element.contains(target));
    if (row === undefined || row.disabled) return;
    if (options.focusOwner === undefined) container.focus();
    commitActive(row.value, false);
    pressRow(row, event);
  };
  const onFocus = (): void => {
    if (disabled() || validActive() !== null) return;
    const rowsNow = navigable();
    const selected = currentSelection().ids.find((id) => rowsNow.some((row) => row.id === id && row.disabled !== true));
    commitActive(selected ?? firstEnabledId(rowsNow) ?? undefined, false);
  };

  container.addEventListener("keydown", onKeydown);
  container.addEventListener("click", onClick);
  container.addEventListener("focus", onFocus);
  write();

  return {
    values() {
      return [...currentSelection().ids];
    },
    value() {
      return currentSelection().ids[0];
    },
    activeValue() {
      return validActive() ?? undefined;
    },
    activeId() {
      return rowFor(validActive())?.element.id;
    },
    selection() {
      return currentSelection();
    },
    setSelection(next) {
      selection = next;
      write();
    },
    firstEnabled() {
      return firstEnabledId(navigable()) ?? undefined;
    },
    lastEnabled() {
      return lastEnabledId(navigable()) ?? undefined;
    },
    setActive(value) {
      commitActive(value, false);
    },
    select(value) {
      choose(value);
    },
    keydown,
    refresh: write,
    dispose() {
      container.removeEventListener("keydown", onKeydown);
      container.removeEventListener("click", onClick);
      container.removeEventListener("focus", onFocus);
    },
  };
}
