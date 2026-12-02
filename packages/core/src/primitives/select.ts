// A select on the headless kernel: a trigger and a listbox panel, no DOM.
//
// The select-only combobox pattern is deliberate and unchanged: focus never
// leaves the trigger, the active option is named on the trigger with
// aria-activedescendant, and the listbox inside the panel is out of the tab
// order. The primitive owns the state, the transitions, the ids and every
// attribute; the adapter owns the trigger's focus, the portal, the position
// binding and the dismissals (the kernel has no element — plan W1-11).
//
// Decisions worth naming, all carried over from the view-based component:
//
// - **The open machine.** Four transitions — open, close, toggle, dismiss —
//   with the same guards: a disabled select refuses to open, and closing a
//   closed panel changes nothing. `onOpenChange` fires once per real transition
//   of the state the primitive renders, which is what the machine used to do.
// - **Controlled is "the host passed `value`".** A controlled single select
//   writes the empty choice as `null`: `undefined` already means "the host does
//   not control me", so it cannot also mean "controlled and empty". A clear
//   reports `null` (an empty array in multiple mode) and changes nothing until
//   the host writes that value back. `valueControlled` records the latch, so a
//   host that removes the prop after supplying it still gets `null` rather than
//   `undefined` from a clear.
// - **The listbox is markup, not a nested listbox.** A nested listbox would own
//   keyboard navigation and its own active row, and the select would have two
//   components arguing over what the active row is while focus is on the
//   trigger. The rows are this primitive's `option` parts, built from the same
//   option model listbox exports.
// - **Enter/Space selects and closes in single mode; in multiple mode the same
//   keys toggle the active row and leave the panel open.** A multi-select that
//   closes after every choice cannot express more than one choice.
// - **The search field is state.** `query` filters the rows, is cleared whenever
//   the panel closes, and never becomes a prop.
// - **Focus is requested, not moved.** `focusToken` bumps whenever a gesture
//   would have called `.focus()`; the adapter watches it and moves focus to the
//   trigger (or to the search field while the panel is open). That keeps the
//   primitive DOM-free without losing the behaviour.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { inputKeyStroke, inputValue, preventInputDefault, stopInputPropagation } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { createInstanceId } from "../id";
import type { Placement } from "../engines/positioning";
import {
  bindSelectButton,
  bindSelectContent,
  bindSelectInput,
  bindSelectRoot,
} from "../bindings/select-behavior";
import {
  filterItems,
  listIntent,
  selectAllIn,
  selectionHas,
  selectionOf,
  toggleRow,
} from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  isSelected,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection } from "./listbox-logic";

/** A value report. `null` is a controlled single select's cleared state;
 * `undefined` is an uncontrolled single select's. */
export type PrimitiveSelectValueChange = (
  value: string | string[] | null | undefined,
) => void;

export type PrimitiveSelectOptions = {
  /** The host's selection. Passing the prop makes selection controlled, and
   * `null` is controlled and empty (an empty array in multiple mode). */
  value?: string | readonly string[] | null;
  /** What is selected when the host does not control it. */
  defaultValue?: string | readonly string[];
  multiple?: boolean;
  disabled?: boolean;
  /** Keeps the trigger focusable but refuses every selection change. */
  readOnly?: boolean;
  invalid?: boolean;
  /** Accessible name of the trigger and the listbox. */
  label?: string;
  /** The rows offered by the panel. */
  options?: readonly ListboxOption[];
  /** What the trigger shows when nothing is selected. */
  placeholder?: string;
  clearable?: boolean;
  /** Puts a search field at the top of the panel that filters the rows. */
  searchable?: boolean;
  /** Renders the select-all row above the options. Only with `multiple`. */
  selectAll?: boolean;
  /** Text for a polite live region at the bottom of the panel. */
  status?: string;
  /** Renders a check inside every selected row. */
  indicator?: boolean;
  /** Copies the selected row's icon into the trigger, before the value. */
  valueIcon?: boolean;
  /** Form field name: every selected value submits under it. */
  name?: string;
  /** Id of a form elsewhere on the page that this select belongs to. */
  form?: string;
  /** Marks the trigger as required for assistive technology and validation styling. */
  required?: boolean;
  /** Preferred panel side; the adapter's engine flips it when there is no room. */
  placement?: Placement;
  /** Main-axis panel offset in pixels, resolved by the adapter. */
  offset?: number;
  /** Cross-axis panel alignment offset in pixels. */
  alignOffset?: number;
  /** Collision padding against the visible viewport boundary. */
  padding?: unknown;
  /** Optional collision boundary element(s). */
  boundary?: unknown;
  /** Optional arrow element getter for floating positioning. */
  arrow?: () => unknown;
  /** Arrow inset padding from the floating panel edges. */
  arrowPadding?: number;
  /** Controlled panel state; leave out for the select to own it. */
  open?: boolean;
  /** Starting panel state when uncontrolled. */
  defaultOpen?: boolean;
  /** Reports a new selection. */
  onChange?: PrimitiveSelectValueChange;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: PrimitiveSelectValueChange;
  /** Reports a panel state change. */
  onOpenChange?: (open: boolean) => void;
  /** Reports that the clear button cleared the selection. */
  onClear?: () => void;
  /** Id prefix for the trigger and listbox. A host value wins. */
  id?: string;
  /** A stable seed for generated ids, supplied by the adapter. */
  idSeed?: string;
};

export type PrimitiveSelectState = {
  /** The uncontrolled panel state; the host's `open` wins when supplied. */
  open: boolean;
  /** The selection in effect, including `null` for a controlled empty choice. */
  value: string | readonly string[] | null | undefined;
  /** The active row's value, or the sentinel value of the select-all row. */
  active: string | undefined;
  /** The search field's text. */
  query: string;
  /** Bumped whenever a gesture would move DOM focus. */
  focusToken: number;
  /** Whether the host has ever supplied `value`. */
  valueControlled: boolean;
  /** The id this instance's ids are built from when the host gave none. */
  autoId: string;
};

export type PrimitiveSelectApi = {
  /** The selection as the trigger renders it. */
  values(): string[];
  /** The single selected value, or the first of a multi-select. */
  value(): string | undefined;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
  /** Closes without asking the adapter to focus the trigger. */
  dismiss(): void;
  /** Clears the selection through the same path the clear button takes. */
  clear(): void;
  /** Selects a value through the same path a press takes. */
  select(value: string): void;
  /** Selects the active row. */
  chooseActive(): void;
  /** Moves the active row one step of the list's keyboard model. */
  moveActive(step: ListStep): void;
  /** Applies a search query: filters the rows and activates the first match. */
  setQuery(query: string): void;
  /** Checks every covered row, or clears them once they are all checked. */
  toggleAll(): void;
  /** The text the trigger shows. */
  displayText(): string;
  entries(): IndexedOption[];
  visible(): IndexedOption[];
  sections(): OptionSection[];
  nav(): IndexedOption[];
  activeValue(): string | undefined;
  activeEntry(): IndexedOption | undefined;
  selectAllEnabled(): boolean;
  selectAllState(): { values: readonly string[]; checked: boolean; indeterminate: boolean };
  instanceId(): string;
  listboxId(): string;
  optionId(index: number): string;
};

/** A sentinel value for the select-all row, which has no host option. */
const SELECT_ALL = "\u0000select-all";

function generateId(seed: string | undefined): string {
  if (seed !== undefined && seed !== "") {
    return "ui-kit-select-" + seed;
  }
  return createInstanceId("select");
}

function instanceIdOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

function listboxIdOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): string {
  return instanceIdOf(state, options) + "-listbox";
}

function entriesOf(options: PrimitiveSelectOptions): IndexedOption[] {
  return indexOptions(options.options ?? []);
}

function selectedValueOf(state: PrimitiveSelectState): readonly string[] {
  return asValues(state.value);
}

/** The rows the panel shows: the search field filters them by label. */
function visibleOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): IndexedOption[] {
  const entries = entriesOf(options);
  if (options.searchable !== true) {
    return entries;
  }
  return filterItems(entries, state.query, (entry) => entry.option.label);
}

function selectAllEnabledOf(options: PrimitiveSelectOptions): boolean {
  return options.multiple === true && options.selectAll === true;
}

function selectAllEntry(): IndexedOption {
  return { option: { value: SELECT_ALL, label: "Select all" }, index: -1 };
}

/** The rows keyboard movement walks, with the select-all row first. */
function navOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): IndexedOption[] {
  const entries = visibleOf(state, options);
  return selectAllEnabledOf(options) ? [selectAllEntry(), ...entries] : entries;
}

/** Whether the panel is on screen: a disabled select is always closed. */
function openOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): boolean {
  if (options.disabled === true) {
    return false;
  }
  return options.open ?? state.open;
}

function activeEntryOf(
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
): IndexedOption | undefined {
  if (!openOf(state, options)) {
    return undefined;
  }
  const nav = navOf(state, options);
  const index = resolveActive(nav, state.active);
  return index === undefined ? undefined : nav[index];
}

function textOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): string {
  const selected = selectedValueOf(state);
  const labels = (options.options ?? [])
    .filter((option) => selected.includes(option.value))
    .map((option) => option.label);
  return labels.length > 0 ? labels.join(", ") : (options.placeholder ?? "Select");
}

function selectAllStateOf(
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
): { values: readonly string[]; checked: boolean; indeterminate: boolean } {
  const values = enabledValues(visibleOf(state, options));
  const selection = selectionOf(selectedValueOf(state));
  const chosen = values.filter((value) => selectionHas(selection, value));
  return {
    values,
    checked: values.length > 0 && chosen.length === values.length,
    indeterminate: chosen.length > 0 && chosen.length !== values.length,
  };
}

/** The option at a slot address; no index means the first repetition. */
function optionAt(
  options: PrimitiveSelectOptions,
  index: number | undefined,
): ListboxOption | undefined {
  return index === undefined ? options.options?.[0] : options.options?.[index];
}

/** The option an icon/label part names: a row, or the trigger's selected row. */
function partOptionOf(
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
  scope: string | undefined,
  index: number | undefined,
): ListboxOption | undefined {
  if (scope === "value") {
    const selected = selectedValueOf(state);
    if (selected.length !== 1) {
      return undefined;
    }
    return (options.options ?? []).find((option) => option.value === selected[0]);
  }
  return optionAt(options, index);
}

function groupAt(
  options: PrimitiveSelectOptions,
  index: number | undefined,
): OptionSection | undefined {
  return groupOptionSections(entriesOf(options))[index ?? 0];
}

/**
 * The trigger's key model, `listIntent` semantics unchanged: Delete clears, the
 * arrows open and move, Enter/Space selects, Escape closes with focus and Tab
 * closes without it. A printable key stays the host's: a select's trigger is a
 * button and has never typed at itself.
 */
function triggerKeyDown(
  event: unknown,
  options: PrimitiveSelectOptions,
  api: PrimitiveSelectApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || options.disabled === true) {
    return;
  }
  const open = api.isOpen();
  const key = stroke.key;
  if (key === "Delete") {
    if (options.clearable !== true || api.values().length === 0) {
      return;
    }
    preventInputDefault(event);
    api.clear();
    return;
  }
  const intent = listIntent(stroke, { homeEnd: open });
  if (intent === undefined) {
    if (key === "Escape") {
      if (!open) {
        return;
      }
      preventInputDefault(event);
      api.close();
      return;
    }
    if (key === "Tab" && open) {
      api.dismiss();
    }
    return;
  }
  if (intent.kind === "type") {
    return;
  }
  if (intent.kind === "activate") {
    preventInputDefault(event);
    if (!open) {
      api.open();
      return;
    }
    api.chooseActive();
    return;
  }
  // A move. Closed, only an arrow opens the panel; Home, End and the page keys
  // need a list on screen to move through and stay unclaimed.
  if (!open) {
    if (key !== "ArrowDown" && key !== "ArrowUp") {
      return;
    }
    preventInputDefault(event);
    api.open();
    if (key === "ArrowUp") {
      api.moveActive("last");
    }
    return;
  }
  preventInputDefault(event);
  api.moveActive(intent.step);
}

/** The search field's key model: the list owns Home/End while it is displayed,
 * a printable key stays the field's own. */
function searchKeyDown(
  event: unknown,
  options: PrimitiveSelectOptions,
  api: PrimitiveSelectApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || options.disabled === true) {
    return;
  }
  const open = api.isOpen();
  const key = stroke.key;
  const intent = listIntent(stroke);
  if (intent?.kind === "move") {
    if (!open) {
      return;
    }
    preventInputDefault(event);
    api.moveActive(intent.step);
    return;
  }
  if (intent?.kind === "activate") {
    preventInputDefault(event);
    api.chooseActive();
    return;
  }
  if (intent?.kind === "type") {
    return;
  }
  if (key === "Escape") {
    if (!open) {
      return;
    }
    preventInputDefault(event);
    api.close();
    return;
  }
  if (key === "Tab" && open) {
    api.dismiss();
  }
}

function searchInput(event: unknown, options: PrimitiveSelectOptions, api: PrimitiveSelectApi): void {
  const value = inputValue(event);
  if (value === undefined || options.disabled === true) {
    return;
  }
  api.setQuery(value);
}

export const selectPrimitive = definePrimitive<
  PrimitiveSelectOptions,
  PrimitiveSelectState,
  PrimitiveSelectApi
>({
  name: "select",
  defaults: {
    multiple: false,
    disabled: false,
    readOnly: false,
    invalid: false,
    label: "",
    options: [],
    placeholder: "Select",
    clearable: false,
    searchable: false,
    selectAll: false,
    indicator: false,
    valueIcon: false,
    placement: "bottom",
    defaultOpen: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    multiple: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    label: "string",
    options: "value",
    placeholder: "string",
    clearable: "boolean",
    searchable: "boolean",
    selectAll: "boolean",
    status: "string",
    indicator: "boolean",
    valueIcon: "boolean",
    name: "string",
    form: "string",
    required: "boolean",
    placement: "string",
    offset: "number",
    alignOffset: "number",
    padding: "value",
    boundary: "value",
    arrow: "callback",
    arrowPadding: "number",
    open: "boolean",
    defaultOpen: "boolean",
    onChange: "callback",
    onValueChange: "callback",
    onOpenChange: "callback",
    onClear: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  controlled: ["value", "open"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    open: (options.open ?? options.defaultOpen === true) === true && options.disabled !== true,
    value: options.value !== undefined ? options.value : options.defaultValue,
    active: undefined,
    query: "",
    focusToken: 0,
    valueControlled: options.value !== undefined,
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId(options.idSeed),
  }),
  sync: (options, state) => {
    if (options.value !== undefined && !state.valueControlled) {
      return { valueControlled: true };
    }
    return undefined;
  },
  api: ({ get, set, options, emit }) => {
    const values = (): readonly string[] => selectedValueOf(get());
    const instanceId = (): string => instanceIdOf(get(), options());
    const rawOpen = (): boolean => options().open ?? get().open;

    const setActive = (value: string | undefined): void => {
      if (get().active !== value) {
        set({ active: value });
      }
    };

    const requestFocus = (): void => set({ focusToken: get().focusToken + 1 });

    const openPanel = (): void => {
      const p = options();
      if (p.disabled === true) {
        return;
      }
      const was = rawOpen();
      const nav = navOf(get(), p);
      const index = firstSelectedEnabled(nav, values()) ?? firstEnabled(nav);
      set({
        open: true,
        ...(p.searchable === true ? { query: "" } : {}),
        active: index === undefined ? undefined : nav[index]?.option.value,
        focusToken: get().focusToken + 1,
      });
      if (!was) {
        emit("onOpenChange", true);
      }
    };

    const closePanel = (focus: boolean): void => {
      const was = rawOpen();
      set({
        open: false,
        active: undefined,
        query: "",
        focusToken: get().focusToken + (focus ? 1 : 0),
      });
      if (was) {
        emit("onOpenChange", false);
      }
    };

    const write = (reported: string | string[] | null | undefined): void => {
      const p = options();
      if (p.disabled === true || p.readOnly === true) {
        return;
      }
      set({ value: reported });
      emit("onChange", reported);
    };

    const choose = (option: ListboxOption): void => {
      const p = options();
      if (p.disabled === true || option.disabled === true) {
        return;
      }
      if (p.multiple === true && p.selectAll === true && option.value === SELECT_ALL) {
        toggleAll();
        return;
      }
      setActive(option.value);
      const selected = values();
      if (p.multiple === true) {
        // selection.ts decides what a toggle means; a select's own half is that
        // a multi-select stays open, because a panel that closes after every
        // choice cannot express a second one.
        const next = toggleRow(selectionOf(selected), option.value);
        write([...next.ids]);
        return;
      }
      write(option.value);
      closePanel(true);
    };

    /** Checks every covered row, or clears them once they are all checked. */
    const toggleAll = (): void => {
      const p = options();
      if (p.disabled === true || p.readOnly === true) {
        return;
      }
      const { values: covered } = selectAllStateOf(get(), p);
      if (covered.length === 0) {
        return;
      }
      const next = selectAllIn(selectionOf(values()), covered);
      write([...next.ids]);
    };

    const moveActive = (step: ListStep): void => {
      const nav = navOf(get(), options());
      const index = moveEnabled(nav, resolveActive(nav, get().active), step);
      const entry = index === undefined ? undefined : nav[index];
      if (entry !== undefined) {
        setActive(entry.option.value);
      }
    };

    const chooseActive = (): void => {
      const nav = navOf(get(), options());
      const index = resolveActive(nav, get().active);
      const entry = index === undefined ? undefined : nav[index];
      if (entry !== undefined) {
        choose(entry.option);
      }
    };

    return {
      values() {
        return [...values()];
      },
      value() {
        return values()[0];
      },
      isOpen() {
        return openOf(get(), options());
      },
      open() {
        openPanel();
      },
      close() {
        closePanel(true);
      },
      toggle() {
        if (openOf(get(), options())) {
          closePanel(true);
        } else {
          openPanel();
        }
      },
      dismiss() {
        closePanel(false);
      },
      clear() {
        const p = options();
        if (p.disabled === true || p.readOnly === true || values().length === 0) {
          return;
        }
        // A controlled select reports the empty choice and keeps rendering the
        // value it was given: the host owns the state.
        const controlled = get().valueControlled || p.value !== undefined;
        set({ value: p.multiple === true ? [] : controlled ? null : undefined });
        emit("onChange", p.multiple === true ? [] : controlled ? null : undefined);
        emit("onClear");
        requestFocus();
      },
      select(value) {
        const option = (options().options ?? []).find((candidate) => candidate.value === value);
        if (option !== undefined) {
          choose(option);
        }
      },
      chooseActive,
      moveActive,
      setQuery(query) {
        set({ query });
        const nav = navOf(get(), options());
        const index = firstEnabled(nav);
        setActive(index === undefined ? undefined : nav[index]?.option.value);
      },
      toggleAll,
      displayText() {
        return textOf(get(), options());
      },
      entries() {
        return entriesOf(options());
      },
      visible() {
        return visibleOf(get(), options());
      },
      sections() {
        return groupOptionSections(visibleOf(get(), options()));
      },
      nav() {
        return navOf(get(), options());
      },
      activeValue() {
        return get().active;
      },
      activeEntry() {
        return activeEntryOf(get(), options());
      },
      selectAllEnabled() {
        return selectAllEnabledOf(options());
      },
      selectAllState() {
        return selectAllStateOf(get(), options());
      },
      instanceId,
      listboxId() {
        return listboxIdOf(get(), options());
      },
      optionId(index) {
        return optionDomId(instanceId(), index);
      },
    };
  },
  slots: (state, options) => {
    const open = openOf(state, options);
    const values = selectedValueOf(state);
    const instanceId = (): string => instanceIdOf(state, options);
    const listboxId = (): string => listboxIdOf(state, options);
    const activeEntry = activeEntryOf(state, options);

    const slots: Record<
      string,
      SlotDefinition<PrimitiveSelectOptions, PrimitiveSelectState, PrimitiveSelectApi>
    > = {
      root: {
        tag: "div",
        state: () => ({
          open,
          requestedOpen: options.open ?? state.open,
          value: state.value,
          values: selectedValueOf(state),
          activeValue: state.active,
          activeIndex: activeEntry === undefined ? undefined : activeEntry.index,
          query: state.query,
          text: textOf(state, options),
          focusToken: state.focusToken,
          disabled: options.disabled === true,
          readOnly: options.readOnly === true,
          invalid: options.invalid === true,
          multiple: options.multiple === true,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "select",
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-readonly": options.readOnly === true ? "" : undefined,
          "data-invalid": options.invalid === true ? "" : undefined,
          "data-multiple": options.multiple === true ? "" : undefined,
          "data-value": values.length === 0 ? undefined : values.join(" "),
        }),
        bind: (el, ctx) => bindSelectRoot(el, ctx),
      },
      button: {
        tag: "button",
        role: "combobox",
        selects: (current, opts) => [
          openOf(current, opts),
          selectedValueOf(current).join(" "),
          opts.disabled === true,
          opts.readOnly === true,
          opts.invalid === true,
          opts.required === true,
          opts.label,
          instanceIdOf(current, opts),
          current.query,
        ],
        state: () => ({
          open,
          value: state.value,
          values: selectedValueOf(state),
          text: textOf(state, options),
          activeValue: state.active,
        }),
        attrs: () => {
          const selected = selectedValueOf(state);
          return {
            type: "button",
            role: "combobox",
            // The trigger is the element a select looks like, and the one a host
            // wraps: it keeps the reference kit's part name.
            "data-part": "button",
            "data-slot": "select-trigger",
            "aria-haspopup": "listbox",
            "aria-expanded": open ? "true" : "false",
            // Only while the listbox exists: a combobox must not reference an
            // id that is not in the document.
            "aria-controls": open ? listboxId() : undefined,
            "aria-label":
              options.label === "" || options.label === undefined ? undefined : options.label,
            "aria-disabled": options.disabled === true ? "true" : undefined,
            "aria-required": options.required === true ? "true" : undefined,
            disabled: options.disabled === true ? true : undefined,
            "data-value": selected.length === 0 ? undefined : selected.join(" "),
            "data-state": open ? "open" : "closed",
            "data-open": open ? "" : undefined,
            "data-disabled": options.disabled === true ? "" : undefined,
            "data-readonly": options.readOnly === true ? "" : undefined,
            "data-invalid": options.invalid === true ? "" : undefined,
            "aria-readonly": options.readOnly === true ? "true" : undefined,
            "aria-invalid": options.invalid === true ? "true" : undefined,
            "data-placeholder": selected.length === 0 ? "" : undefined,
          };
        },
        live: (current, opts) => {
          const entry = activeEntryOf(current, opts);
          return {
            "aria-activedescendant":
              entry === undefined
                ? undefined
                : optionDomId(instanceIdOf(current, opts), entry.index),
          };
        },
        on: (_current, currentOptions, ctx) => ({
          click: () => {
            ctx.api.toggle();
          },
          keydown: (event) => triggerKeyDown(event, currentOptions, ctx.api),
        }),
        bind: (el, ctx) => bindSelectButton(el, ctx),
      },
      value: {
        tag: "span",
        selects: (current, opts) => [textOf(current, opts)],
        state: () => ({ text: textOf(state, options) }),
        attrs: (): Record<string, AttrValue> => ({
          "data-select-value": "",
          "data-slot": "select-value",
          "data-placeholder": selectedValueOf(state).length === 0 ? "" : undefined,
        }),
      },
      icon: {
        tag: "span",
        selects: (current, opts, address) => {
          const option = partOptionOf(current, opts, address.scope, address.index);
          return [option?.value, option?.icon];
        },
        when: (_current, _options, address) =>
          partOptionOf(state, options, address.scope, address.index)?.icon !== undefined,
        state: (_current, _options, address) => ({
          value: partOptionOf(state, options, address.scope, address.index)?.value,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> =>
          address.scope === "value"
            ? {
                "data-part": "icon",
                "data-slot": "select-value-icon",
                "aria-hidden": "true",
              }
            : {
                "data-part": "icon",
                "data-slot": "select-item-icon",
                "aria-hidden": "true",
              },
      },
      label: {
        tag: "span",
        selects: (_current, opts, address) =>
          address.scope === "group"
            ? [groupAt(opts, address.index)?.group]
            : [optionAt(opts, address.index)?.label],
        when: (_current, _options, address) =>
          address.scope === "group"
            ? groupAt(options, address.index)?.group !== undefined
            : optionAt(options, address.index) !== undefined,
        state: (_current, _options, address) => ({
          label:
            address.scope === "group"
              ? groupAt(options, address.index)?.group
              : optionAt(options, address.index)?.label,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> =>
          address.scope === "group"
            ? {
                "data-part": "label",
                "data-slot": "select-group-label",
                "aria-hidden": "true",
              }
            : {
                "data-part": "label",
                "data-slot": "select-item-text",
              },
      },
      indicator: {
        tag: "span",
        selects: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const currentValues = selectedValueOf(current);
          return [
            opts.indicator === true,
            option?.value,
            option !== undefined && isSelected(currentValues, option.value),
          ];
        },
        when: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          return (
            options.indicator === true &&
            option !== undefined &&
            isSelected(values, option.value)
          );
        },
        state: (_current, _options, address) => ({
          value: optionAt(options, address.index)?.value,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "indicator",
          "data-slot": "select-item-indicator",
          "data-selected": "",
          "aria-hidden": "true",
        }),
      },
      group: {
        tag: "div",
        when: (_current, _options, address) => groupAt(options, address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          group: groupAt(options, address.index)?.group,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "select-group",
          "aria-label": groupAt(options, address.index)?.group,
        }),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const currentValues = selectedValueOf(current);
          return [
            openOf(current, opts),
            option?.value,
            option?.label,
            option?.disabled === true,
            option?.icon,
            option !== undefined && isSelected(currentValues, option.value),
            instanceIdOf(current, opts),
            current.query,
            address.index,
          ];
        },
        when: (_current, _options, address) => optionAt(options, address.index) !== undefined,
        state: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          return {
            index: address.index ?? 0,
            value: option?.value,
            label: option?.label,
            disabled: option?.disabled === true,
            selected: option === undefined ? false : isSelected(values, option.value),
            active: option !== undefined && state.active === option.value,
          };
        },
        attrs: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined) {
            return {};
          }
          const optionDisabled = option.disabled === true;
          const optionSelected = isSelected(values, option.value);
          return {
            role: "option",
            // The row is the listbox family's "option" part, so base.css's row
            // rule reaches it the same way it reaches a listbox row.
            "data-part": "option",
            id: optionDomId(instanceId(), address.index ?? 0),
            "aria-selected": optionSelected ? "true" : "false",
            "aria-disabled": optionDisabled ? "true" : undefined,
            "data-value": option.value,
            "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
            "data-selected": optionSelected ? "" : undefined,
            "data-disabled": optionDisabled ? "" : undefined,
            "data-slot": "select-item",
            "data-has-icon": option.icon === undefined ? undefined : "",
          };
        },
        live: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const isOpen = openOf(current, opts);
          const active =
            isOpen && option !== undefined && activeEntryOf(current, opts)?.option.value === option.value;
          return {
            "data-active": active ? "" : undefined,
            "data-highlighted": active ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined || option.disabled === true) {
            return {};
          }
          return { click: () => ctx.api.select(option.value) };
        },
      },
      all: {
        tag: "div",
        role: "option",
        selects: (current, opts) => {
          const all = selectAllStateOf(current, opts);
          return [
            selectAllEnabledOf(opts),
            openOf(current, opts),
            all.checked,
            all.indeterminate,
            all.values.length === 0,
            instanceIdOf(current, opts),
          ];
        },
        when: () => selectAllEnabledOf(options),
        state: () => ({
          ...selectAllStateOf(state, options),
          active: state.active === SELECT_ALL,
        }),
        attrs: (): Record<string, AttrValue> => {
          const all = selectAllStateOf(state, options);
          return {
            role: "option",
            id: optionDomId(instanceId(), -1),
            "aria-selected": all.checked ? "true" : "false",
            "aria-checked": all.checked ? "true" : all.indeterminate ? "mixed" : "false",
            "aria-disabled": all.values.length === 0 ? "true" : undefined,
            "data-part": "all",
            "data-slot": "select-select-all",
            "data-state": all.checked
              ? "checked"
              : all.indeterminate
                ? "indeterminate"
                : "unchecked",
            "data-checked": all.checked ? "" : undefined,
            "data-indeterminate": all.indeterminate ? "" : undefined,
            "data-disabled": all.values.length === 0 ? "" : undefined,
          };
        },
        live: (current, opts) => {
          const active = openOf(current, opts) && current.active === SELECT_ALL;
          return {
            "data-active": active ? "" : undefined,
            "data-highlighted": active ? "" : undefined,
          };
        },
        on: (_current, _options, ctx) => ({
          click: () => ctx.api.toggleAll(),
        }),
      },
      input: {
        tag: "input",
        role: "combobox",
        when: () => options.searchable === true,
        state: () => ({
          query: state.query,
          activeValue: state.active,
        }),
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          role: "combobox",
          autocomplete: "off",
          value: state.query,
          "aria-label":
            options.label === "" || options.label === undefined
              ? "Search options"
              : "Search " + options.label,
          "aria-autocomplete": "list",
          "aria-expanded": "true",
          "aria-controls": listboxId(),
          "data-part": "input",
          "data-slot": "select-input",
        }),
        live: (current, opts) => {
          const entry = activeEntryOf(current, opts);
          return {
            "aria-activedescendant":
              entry === undefined
                ? undefined
                : optionDomId(instanceIdOf(current, opts), entry.index),
          };
        },
        on: (_current, currentOptions, ctx) => ({
          input: (event) => searchInput(event, currentOptions, ctx.api),
          keydown: (event) => searchKeyDown(event, currentOptions, ctx.api),
        }),
        bind: (el, ctx) => bindSelectInput(el, ctx),
      },
      listbox: {
        tag: "div",
        role: "listbox",
        when: () => open,
        state: () => ({
          open,
          values: selectedValueOf(state),
          activeValue: state.active,
        }),
        attrs: (): Record<string, AttrValue> => {
          const selected = selectedValueOf(state);
          return {
            role: "listbox",
            id: listboxId(),
            // The panel's list is a part; the panel div around it keeps its
            // data-select-panel hook and stays unmarked.
            "data-part": "listbox",
            "data-slot": "select-list",
            // Focus stays on the trigger, so the list is not a tab stop.
            tabindex: -1,
            "aria-multiselectable": options.multiple === true ? "true" : "false",
            "aria-label":
              options.label === "" || options.label === undefined ? undefined : options.label,
            "data-value": selected.length === 0 ? undefined : selected.join(" "),
            "data-has-icons":
              (options.options ?? []).some((option) => option.icon !== undefined)
                ? ""
                : undefined,
          };
        },
      },
      content: {
        tag: "div",
        portal: true,
        when: () => open,
        state: () => ({ open }),
        attrs: (): Record<string, AttrValue> => ({
          "data-select-panel": "",
          "data-slot": "select-content",
          "data-state": "open",
          "data-open": "",
          "data-multiple": options.multiple === true ? "" : undefined,
        }),
        bind: (el, ctx) => bindSelectContent(el, ctx),
      },
      status: {
        tag: "div",
        role: "status",
        when: () => options.status !== undefined,
        state: () => ({ status: options.status }),
        attrs: (): Record<string, AttrValue> => ({
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-part": "status",
          "data-slot": "select-status",
        }),
      },
      // One hidden carrier per selected value. A multi-select submits every
      // value under the same name, which is how an HTML form expresses a list.
      carrier: {
        tag: "input",
        when: (_current, _options, address) => {
          const index = address.index;
          return index !== undefined && index < selectedValueOf(state).length;
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          return {
            type: "hidden",
            name: options.name === undefined || options.name === "" ? undefined : options.name,
            form: options.form === undefined || options.form === "" ? undefined : options.form,
            value: selectedValueOf(state)[index] ?? "",
            "data-slot": "select-carrier",
          };
        },
      },
      clear: {
        tag: "button",
        selects: (current, opts) => [
          opts.clearable === true &&
            opts.disabled !== true &&
            selectedValueOf(current).length > 0,
        ],
        when: () =>
          options.clearable === true &&
          options.disabled !== true &&
          selectedValueOf(state).length > 0,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Clear",
          tabindex: -1,
          "data-clear": "",
          "data-slot": "select-clear",
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => {
            // The adapter places this button beside the trigger, but a composed
            // host may nest it. Stopping the click keeps a nested clear from
            // toggling the trigger as well as clearing it.
            preventInputDefault(event);
            stopInputPropagation(event);
            ctx.api.clear();
          },
        }),
      },
    };
    return slots;
  },
  agent: {
    slot: ["root", "trigger", "content"],
    actions: ["open", "close", "toggle", "select", "clear", "setQuery"],
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        if (value === "") {
          api.clear();
          return true;
        }
        api.select(value);
        return true;
      },
    }),
  },
});
