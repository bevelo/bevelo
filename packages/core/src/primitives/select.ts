// A select on the headless kernel: a trigger and a listbox panel, no DOM.
//
// The select-only combobox pattern: focus moves to the options while the
// list is open, one option at a time, and returns to the trigger when it
// closes. With `virtualFocus`, focus stays on the trigger instead and
// aria-activedescendant names the active option; with a search field, focus
// stays in the field and the field names it. The primitive owns the state,
// the transitions, the ids and every attribute; the binding owns focus, the
// position, the dismissals, a press that drags to an option, and the form.
//
// Decisions worth naming:
//
// - **The open machine.** Four transitions — open, close, toggle, dismiss —
//   with two guards: a disabled select refuses to open, and closing a closed
//   panel changes nothing. `onOpenChange` fires once per real transition of the
//   state the primitive renders.
// - **Controlled is "the host passed `value`".** A single select reports the
//   empty choice as `null`. A controlled select keeps rendering the value it was
//   given until the host writes the reported one back.
// - **Every change is cancelable.** `onChange` receives `(value, details)`;
//   `details.cancel()` keeps the selection, and `details.reason` says what made
//   the change.
// - **The listbox is markup, not a nested listbox.** The rows are this
//   primitive's `option` parts, built from the same option model listbox
//   exports, and the keys reach them from the listbox around them.
// - **Enter/Space selects and closes in single mode; in multiple mode the same
//   keys toggle the active row and leave the panel open.** A multi-select that
//   closes after every choice cannot express more than one choice.
// - **Typing searches by first letters.** In the open list it moves to the
//   next option whose label starts with the text; on the closed trigger it
//   selects it, as a native select does. A pause starts a new search.
// - **The search field is state.** `query` filters the rows, is cleared whenever
//   the panel closes, and never becomes a prop.
// - **Focus is requested, not moved.** `focusToken` bumps whenever a gesture
//   would have called `.focus()`; the binding watches it and moves focus to the
//   trigger, the active option or the search field. That keeps the primitive
//   DOM-free without losing the behaviour.
//
// @stable

import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKeyStroke, inputValue, preventInputDefault, stopInputPropagation } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import type { PopupPlacement, PositionOffset, Rect } from "../engines/positioning";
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
import { typeaheadStep } from "../foundation/lists/typeahead";
import {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  isSelected,
  lastEnabled,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection } from "./listbox-logic";
import { ariaFlag, ariaTrue, attrFlag } from "./internal-attrs";

/** What made a select's value change. */
export type SelectChangeReason =
  | "item-press"
  | "list-navigation"
  | "clear-press"
  | "reset"
  | "imperative";

/** A value report: a single select's value or `null`, or a multiple one's
 * list. `details.cancel()` keeps the selection. */
export type PrimitiveSelectValueChange = (
  value: string | string[] | null,
  details: ChangeDetails<SelectChangeReason>,
) => void;

/** Where the highlight starts when the list opens. */
export type SelectOpenFocus = "selected" | "first" | "last";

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
  /** Whether the search field filters the rows; false leaves them to the host. */
  filter?: boolean;
  /** Keeps focus on the trigger while the list is open, which names the
   * active option with aria-activedescendant. */
  virtualFocus?: boolean;
  /** Moves focus to the options while the list is open, even with a search field, and names no active descendant. Set after a screen reader's tap on the trigger. */
  listFocus?: boolean;
  /** Places the panel so its selected option sits over the trigger. */
  alignItemWithTrigger?: boolean;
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
  placement?: PopupPlacement;
  /** Main-axis panel offset in pixels, resolved by the adapter. */
  offset?: PositionOffset;
  /** Cross-axis panel alignment offset in pixels. */
  alignOffset?: PositionOffset;
  /** Collision padding against the visible viewport boundary. */
  padding?: number;
  /** Probe returning the collision boundary rectangle. */
  boundary?: () => Rect | undefined;
  /** Optional arrow element getter for floating positioning. */
  arrow?: () => HTMLElement | undefined;
  /** Arrow inset padding from the floating panel edges. */
  arrowPadding?: number;
  /** Controlled panel state; leave out for the select to own it. */
  open?: boolean;
  /** Starting panel state when uncontrolled. */
  defaultOpen?: boolean;
  /** Reports a new selection. */
  onChange?: PrimitiveSelectValueChange;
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
  /** What was typed in the current first-letter search. */
  typed: string;
  /** When the last letter of that search was typed, in event time. */
  typedAt: number;
  /** Whether the keyboard or a pointer last moved the highlight. */
  modality: "keyboard" | "pointer";
  /** Whether a disabled fieldset around the select disables it. */
  formDisabled: boolean;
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
  /** Whether the select takes no input: disabled, or in a disabled fieldset. */
  isDisabled(): boolean;
  /** Opens with the highlight on the selected option, or the first or last one. */
  open(focus?: SelectOpenFocus): void;
  close(): void;
  toggle(): void;
  /** Closes without asking the adapter to focus the trigger. */
  dismiss(): void;
  /** Clears the selection through the same path the clear button takes. */
  clear(event?: unknown): void;
  /** Selects a value through the same path a press takes. */
  select(value: string, event?: unknown): void;
  /** Selects the active row. */
  chooseActive(event?: unknown): void;
  /** Chooses the active row of a single select and closes, as Alt+ArrowUp does. */
  chooseAndClose(event?: unknown): void;
  /** Moves the active row one step of the list's keyboard model. */
  moveActive(step: ListStep): void;
  /** Moves the highlight to a row under the pointer. */
  highlight(value: string): void;
  /** Records whether the keyboard or a pointer is in use. */
  setModality(modality: "keyboard" | "pointer"): void;
  /** Highlights the next row whose label starts with what was typed. Returns whether one did. */
  typeHighlight(text: string, event?: unknown): boolean;
  /** Selects the next row whose label starts with what was typed, with the list closed. Returns whether one did. */
  typeSelect(text: string, event?: unknown): boolean;
  /** Whether a first-letter search is under way. */
  typing(event?: unknown): boolean;
  /** A primary press on the trigger: opens or closes now, and the click after it is ignored. Returns whether it opened. */
  press(): boolean;
  /** A click on the trigger: toggles, unless a press already did. */
  triggerClick(): void;
  /** A press ended off the trigger, so no click follows it. */
  releasePress(): void;
  /** Returns to `defaultValue`, as a form reset does. */
  reset(): void;
  /** Asks the binding to focus the trigger, or the list while it is open. */
  focus(): void;
  /** Whether a disabled fieldset disables the select. */
  setFormDisabled(disabled: boolean): void;
  /** Applies a search query: filters the rows and activates the first match. */
  setQuery(query: string): void;
  /** Checks every covered row, or clears them once they are all checked. */
  toggleAll(event?: unknown): void;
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


/** Whether focus stays off the options: on the trigger, or in the search field. */
function keepsTrigger(options: PrimitiveSelectOptions): boolean {
  return (options.virtualFocus === true || options.searchable === true) && options.listFocus !== true;
}

function instanceIdOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

function listboxIdOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): string {
  return instanceIdOf(state, options) + "-listbox";
}

let cachedSelectRaw: readonly ListboxOption[] | undefined;
let cachedSelectIndexed: IndexedOption[] | undefined;

function entriesOf(options: PrimitiveSelectOptions): IndexedOption[] {
  const raw = options.options ?? [];
  if (cachedSelectIndexed !== undefined && cachedSelectRaw === raw) {
    return cachedSelectIndexed;
  }
  const indexed = indexOptions(raw);
  cachedSelectRaw = raw;
  cachedSelectIndexed = indexed;
  return indexed;
}

function selectedValueOf(state: PrimitiveSelectState): readonly string[] {
  return asValues(state.value);
}

let cachedSelectVisibleOptions: readonly ListboxOption[] | undefined;
let cachedSelectVisibleQuery: string | undefined;
let cachedSelectVisibleFilter: PrimitiveSelectOptions["filter"] | undefined;
let cachedSelectVisibleSearchable = false;
let cachedSelectVisibleResult: IndexedOption[] | undefined;

/** The rows the panel shows: the search field filters them by label. */
function visibleOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): IndexedOption[] {
  const rawOptions = options.options ?? [];
  const shouldFilter = options.searchable === true && options.filter !== false;
  const query = shouldFilter ? state.query : "";
  const filterOpt = options.filter;
  if (
    cachedSelectVisibleResult !== undefined &&
    cachedSelectVisibleOptions === rawOptions &&
    cachedSelectVisibleSearchable === shouldFilter &&
    cachedSelectVisibleQuery === query &&
    cachedSelectVisibleFilter === filterOpt
  ) {
    return cachedSelectVisibleResult;
  }
  const entries = entriesOf(options);
  const result = shouldFilter
    ? filterItems(entries, query, (entry) => entry.option.label)
    : entries;
  cachedSelectVisibleOptions = rawOptions;
  cachedSelectVisibleSearchable = shouldFilter;
  cachedSelectVisibleQuery = query;
  cachedSelectVisibleFilter = filterOpt;
  cachedSelectVisibleResult = result;
  return result;
}

function selectAllEnabledOf(options: PrimitiveSelectOptions): boolean {
  return options.multiple === true && options.selectAll === true;
}

function selectAllEntry(): IndexedOption {
  return { option: { value: SELECT_ALL, label: "Select all" }, index: -1 };
}

let cachedSelectNavVisible: IndexedOption[] | undefined;
let cachedSelectNavAll = false;
let cachedSelectNavResult: IndexedOption[] | undefined;

/** The rows keyboard movement walks, with the select-all row first. */
function navOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): IndexedOption[] {
  const entries = visibleOf(state, options);
  const withAll = selectAllEnabledOf(options);
  if (
    cachedSelectNavResult !== undefined &&
    cachedSelectNavVisible === entries &&
    cachedSelectNavAll === withAll
  ) {
    return cachedSelectNavResult;
  }
  const result = withAll ? [selectAllEntry(), ...entries] : entries;
  cachedSelectNavVisible = entries;
  cachedSelectNavAll = withAll;
  cachedSelectNavResult = result;
  return result;
}

function disabledOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): boolean {
  return options.disabled === true || state.formDisabled;
}

/** Whether the panel is on screen: a disabled select is always closed. */
function openOf(state: PrimitiveSelectState, options: PrimitiveSelectOptions): boolean {
  if (disabledOf(state, options)) {
    return false;
  }
  return options.open ?? state.open;
}

/**
 * The active row's position. With a search field, a row the results no longer
 * hold hands the highlight to the first match, since focus stays in the field
 * and Enter must choose what it shows.
 */
function activeIndexOf(
  nav: readonly IndexedOption[],
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
): number | undefined {
  const index = resolveActive(nav, state.active);
  return index === undefined && options.searchable === true ? firstEnabled(nav) : index;
}

let cachedHighlightNav: readonly IndexedOption[] | undefined;
let cachedHighlightActive: string | undefined;
let cachedHighlightSearchable = false;
let cachedHighlightEntry: IndexedOption | undefined;

/**
 * The row the panel highlights, open or not. Closing keeps the highlight, so
 * nothing inside the panel changes as it leaves the page.
 */
function highlightedOf(
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
): IndexedOption | undefined {
  const nav = navOf(state, options);
  const searchable = options.searchable === true;
  if (
    cachedHighlightNav === nav &&
    cachedHighlightActive === state.active &&
    cachedHighlightSearchable === searchable
  ) {
    return cachedHighlightEntry;
  }
  const index = activeIndexOf(nav, state, options);
  const entry = index === undefined ? undefined : nav[index];
  cachedHighlightNav = nav;
  cachedHighlightActive = state.active;
  cachedHighlightSearchable = searchable;
  cachedHighlightEntry = entry;
  return entry;
}

/** The active row while the panel is open. */
function activeEntryOf(
  state: PrimitiveSelectState,
  options: PrimitiveSelectOptions,
): IndexedOption | undefined {
  return openOf(state, options) ? highlightedOf(state, options) : undefined;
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

/** How long a pause starts a new first-letter search, in milliseconds. */
const TYPE_PAUSE = 500;

/** An event's time, which orders keystrokes even when the page is busy. */
function eventTime(event: unknown): number {
  const stamp = (event as { timeStamp?: unknown } | undefined)?.timeStamp;
  return typeof stamp === "number" && stamp > 0 ? stamp : Date.now();
}

/** Whether a key went to a link, which follows itself on Enter. */
function onLink(event: unknown): boolean {
  const target = (event as { target?: unknown } | null)?.target as
    | { matches?: (selector: string) => boolean }
    | undefined;
  return typeof target?.matches === "function" && target.matches("a[href]");
}

/** One printable character typed without a shortcut modifier. */
function typedText(stroke: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): string | undefined {
  return [...stroke.key].length === 1 && stroke.ctrlKey !== true && stroke.metaKey !== true && stroke.altKey !== true
    ? stroke.key
    : undefined;
}

/**
 * The trigger's key model. Closed, the arrows, Enter and Space open the list,
 * Home and End open it on the first or last option, Delete clears, and a
 * letter selects the next option that starts with it. Open with
 * `virtualFocus`, the trigger takes the list's keys.
 */
function triggerKeyDown(
  event: unknown,
  options: PrimitiveSelectOptions,
  api: PrimitiveSelectApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || api.isDisabled()) {
    return;
  }
  const key = stroke.key;
  if (api.isOpen()) {
    if (options.virtualFocus === true && options.searchable !== true) {
      listKeyDown(event, api, true);
      return;
    }
    if (key === "Escape") {
      preventInputDefault(event);
      api.close();
    } else if (key === "Tab") {
      api.dismiss();
    }
    return;
  }
  if (key === "Delete") {
    if (options.clearable !== true || api.values().length === 0) {
      return;
    }
    preventInputDefault(event);
    api.clear(event);
    return;
  }
  if (key === " " && api.typing(event)) {
    preventInputDefault(event);
    if (api.typeSelect(key, event)) {
      return;
    }
  }
  if (stroke.altKey !== true || key === "ArrowDown" || key === "ArrowUp") {
    const focus: SelectOpenFocus | undefined =
      key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " "
        ? "selected"
        : key === "Home"
          ? "first"
          : key === "End"
            ? "last"
            : undefined;
    if (focus !== undefined) {
      preventInputDefault(event);
      api.setModality("keyboard");
      api.open(focus);
      return;
    }
  }
  const text = typedText(stroke);
  if (text !== undefined && api.typeSelect(text, event)) {
    preventInputDefault(event);
  }
}

/**
 * The open list's key model, from a focused option or, with `virtualFocus`,
 * from the trigger: the arrows, Home, End and the page keys move, Enter and
 * Space choose, Alt+ArrowUp chooses and closes, Escape closes and a letter
 * moves to the next option that starts with it. Tab from an option is the
 * binding's, which hands focus back to the trigger first.
 */
function listKeyDown(event: unknown, api: PrimitiveSelectApi, fromTrigger: boolean): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || api.isDisabled()) {
    return;
  }
  const key = stroke.key;
  if (stroke.altKey === true && key === "ArrowDown") {
    return;
  }
  if (stroke.altKey === true && key === "ArrowUp") {
    preventInputDefault(event);
    api.chooseAndClose(event);
    return;
  }
  if (key === "Escape") {
    preventInputDefault(event);
    api.close();
    return;
  }
  if (key === "Tab") {
    if (fromTrigger) {
      api.dismiss();
    }
    return;
  }
  const intent = listIntent(stroke);
  if (intent?.kind === "move") {
    preventInputDefault(event);
    api.setModality("keyboard");
    api.moveActive(intent.step);
    return;
  }
  if (intent?.kind === "activate") {
    if (key === " " && api.typing(event)) {
      preventInputDefault(event);
      if (api.typeHighlight(key, event)) {
        return;
      }
    }
    // A link follows itself, and its click chooses it.
    if (key === "Enter" && onLink(event)) {
      return;
    }
    preventInputDefault(event);
    api.chooseActive(event);
    return;
  }
  const text = typedText(stroke);
  if (text !== undefined && api.typeHighlight(text, event)) {
    preventInputDefault(event);
  }
}

/** The search field's key model: the arrows and the page keys move the
 * highlight, Enter chooses, Escape closes, and every other key, Home, End and
 * Space among them, is the field's own. */
function searchKeyDown(
  event: unknown,
  _options: PrimitiveSelectOptions,
  api: PrimitiveSelectApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || api.isDisabled() || !api.isOpen()) {
    return;
  }
  const key = stroke.key;
  if (stroke.altKey === true && key === "ArrowUp") {
    preventInputDefault(event);
    api.chooseAndClose(event);
    return;
  }
  if (key === "Escape") {
    preventInputDefault(event);
    api.close();
    return;
  }
  if (key === "Enter") {
    preventInputDefault(event);
    api.chooseActive(event);
    return;
  }
  const intent = listIntent(stroke, { homeEnd: false });
  if (intent?.kind === "move") {
    preventInputDefault(event);
    api.setModality("keyboard");
    api.moveActive(intent.step);
  }
}

function searchInput(event: unknown, options: PrimitiveSelectOptions, api: PrimitiveSelectApi): void {
  const value = inputValue(event);
  if (value === undefined || options.disabled === true) {
    return;
  }
  api.setQuery(value);
}

export const selectPrimitive = /* @__PURE__ */ definePrimitive<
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
    filter: "boolean",
    virtualFocus: "boolean",
    listFocus: "boolean",
    alignItemWithTrigger: "boolean",
    selectAll: "boolean",
    status: "string",
    indicator: "boolean",
    valueIcon: "boolean",
    name: "string",
    form: "string",
    required: "boolean",
    placement: "string",
    offset: "value",
    alignOffset: "value",
    padding: "value",
    boundary: "value",
    arrow: "callback",
    arrowPadding: "number",
    open: "boolean",
    defaultOpen: "boolean",
    onChange: "callback",
    onOpenChange: "callback",
    onClear: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["active", "typed", "typedAt", "modality"],
  controlled: ["value", "open"],
  state: (options) => ({
    open: (options.open ?? options.defaultOpen === true) === true && options.disabled !== true,
    value: options.value !== undefined ? options.value : options.defaultValue,
    active: undefined,
    query: "",
    focusToken: 0,
    typed: "",
    typedAt: 0,
    modality: "keyboard",
    formDisabled: false,
    valueControlled: options.value !== undefined,
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId("select", options.idSeed),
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
    const isDisabled = (): boolean => disabledOf(get(), options());
    const isOpen = (): boolean => openOf(get(), options());

    const setActive = (value: string | undefined): void => {
      if (get().active !== value) {
        set({ active: value });
      }
    };

    const requestFocus = (): void => set({ focusToken: get().focusToken + 1 });

    const openPanel = (focus: SelectOpenFocus = "selected"): void => {
      const p = options();
      if (isDisabled()) {
        return;
      }
      const was = rawOpen();
      // Opening lands on an option; the select-all row is a bulk action the
      // arrow keys still reach.
      const nav = navOf({ ...get(), query: "" }, p).filter((entry) => entry.option.value !== SELECT_ALL);
      const index =
        focus === "first"
          ? firstEnabled(nav)
          : focus === "last"
            ? lastEnabled(nav)
            : (firstSelectedEnabled(nav, values()) ?? firstEnabled(nav));
      set({
        open: true,
        query: "",
        typed: "",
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
        query: "",
        typed: "",
        focusToken: get().focusToken + (focus ? 1 : 0),
      });
      if (was) {
        emit("onOpenChange", false);
      }
    };

    /** Reports a change and applies it unless the host canceled it. */
    const write = (
      reported: string | string[] | null,
      reason: SelectChangeReason,
      event?: unknown,
    ): boolean => {
      const p = options();
      if (reason !== "reset" && (isDisabled() || p.readOnly === true)) {
        return false;
      }
      const details = createDetails<SelectChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", reported, details);
      if (details.canceled) {
        return false;
      }
      set({ value: reported });
      return true;
    };

    const choose = (option: ListboxOption, event?: unknown): void => {
      const p = options();
      if (isDisabled() || option.disabled === true) {
        return;
      }
      if (p.multiple === true && p.selectAll === true && option.value === SELECT_ALL) {
        toggleAll(event);
        return;
      }
      setActive(option.value);
      if (p.multiple === true) {
        // selection.ts decides what a toggle means; a select's own half is that
        // a multi-select stays open, because a panel that closes after every
        // choice cannot express a second one.
        const next = toggleRow(selectionOf(values()), option.value);
        write([...next.ids], "item-press", event);
        return;
      }
      if (!values().includes(option.value)) {
        write(option.value, "item-press", event);
      }
      closePanel(true);
    };

    /** Checks every covered row, or clears them once they are all checked. */
    const toggleAll = (event?: unknown): void => {
      const p = options();
      if (isDisabled() || p.readOnly === true) {
        return;
      }
      const { values: covered } = selectAllStateOf(get(), p);
      if (covered.length === 0) {
        return;
      }
      const next = selectAllIn(selectionOf(values()), covered);
      write([...next.ids], "item-press", event);
    };

    const moveActive = (step: ListStep): void => {
      const nav = navOf(get(), options());
      const index = moveEnabled(nav, activeIndexOf(nav, get(), options()), step);
      const entry = index === undefined ? undefined : nav[index];
      set({ typed: "" });
      if (entry !== undefined) {
        setActive(entry.option.value);
      }
    };

    const activeOption = (): ListboxOption | undefined => {
      const nav = navOf(get(), options());
      const index = activeIndexOf(nav, get(), options());
      return index === undefined ? undefined : nav[index]?.option;
    };

    const chooseActive = (event?: unknown): void => {
      const option = activeOption();
      if (option !== undefined) {
        choose(option, event);
      }
    };

    /** The next row whose label starts with what was typed, from `from`, or
     * null. A pause, or a letter that doesn't extend a match, starts over. */
    const typedTarget = (
      rows: readonly IndexedOption[],
      text: string,
      from: string | undefined,
      event: unknown,
    ): string | null => {
      const now = eventTime(event);
      const current = get();
      const buffer = now - current.typedAt > TYPE_PAUSE ? "" : current.typed;
      const typeRows = rows
        .filter((entry) => entry.option.value !== SELECT_ALL)
        .map((entry) => ({
          id: entry.option.value,
          label: entry.option.label,
          disabled: entry.option.disabled === true,
        }));
      // A longer search matches from the top, so the row it started on can match again.
      let step = buffer === "" ? undefined : typeaheadStep(typeRows, null, buffer, text);
      if (step === undefined || step.buffer !== buffer + text) {
        step = typeaheadStep(typeRows, from ?? null, "", text);
      }
      set({ typed: step.buffer, typedAt: now });
      return step.claimed ? step.target : null;
    };

    // Set by a press that opened or closed the list, so the click after it is ignored.
    let pressClick = false;

    const api: PrimitiveSelectApi = {
      values() {
        return [...values()];
      },
      value() {
        return values()[0];
      },
      isOpen,
      isDisabled,
      open(focus) {
        openPanel(focus);
      },
      close() {
        closePanel(true);
      },
      toggle() {
        if (isOpen()) {
          closePanel(true);
        } else {
          openPanel();
        }
      },
      dismiss() {
        closePanel(false);
      },
      clear(event) {
        const p = options();
        if (isDisabled() || p.readOnly === true || values().length === 0) {
          return;
        }
        // A controlled select reports the empty choice and keeps rendering the
        // value it was given: the host owns the state.
        if (write(p.multiple === true ? [] : null, "clear-press", event)) {
          emit("onClear");
        }
        requestFocus();
      },
      select(value, event) {
        const option =
          navOf(get(), options()).find((candidate) => candidate.option.value === value)?.option ??
          (options().options ?? []).find((candidate) => candidate.value === value);
        if (option !== undefined) {
          choose(option, event);
        }
      },
      chooseActive,
      chooseAndClose(event) {
        const option = activeOption();
        if (option !== undefined && options().multiple !== true) {
          choose(option, event);
          return;
        }
        closePanel(true);
      },
      moveActive,
      highlight(value) {
        const option = navOf(get(), options()).find((entry) => entry.option.value === value)?.option;
        if (option === undefined || option.disabled === true) {
          return;
        }
        if (get().modality !== "pointer") {
          set({ modality: "pointer" });
        }
        setActive(value);
      },
      setModality(modality) {
        if (get().modality !== modality) {
          set({ modality });
        }
      },
      typeHighlight(text, event) {
        const target = typedTarget(navOf(get(), options()), text, get().active, event);
        if (target === null) {
          return false;
        }
        set({ modality: "keyboard" });
        setActive(target);
        return true;
      },
      typeSelect(text, event) {
        const p = options();
        if (p.multiple === true || p.readOnly === true || isDisabled()) {
          return false;
        }
        const target = typedTarget(entriesOf(p), text, values()[0], event);
        if (target === null) {
          return false;
        }
        if (!values().includes(target)) {
          write(target, "list-navigation", event);
        }
        return true;
      },
      typing(event) {
        const current = get();
        return current.typed !== "" && eventTime(event) - current.typedAt <= TYPE_PAUSE;
      },
      press() {
        if (isDisabled()) {
          return false;
        }
        pressClick = true;
        set({ modality: "pointer" });
        const opening = !isOpen();
        if (opening) {
          openPanel();
        } else {
          closePanel(true);
        }
        return opening;
      },
      triggerClick() {
        if (pressClick) {
          pressClick = false;
          return;
        }
        api.toggle();
      },
      releasePress() {
        pressClick = false;
      },
      reset() {
        const p = options();
        if (p.value !== undefined && p.defaultValue === undefined) {
          return;
        }
        const next = asValues(p.defaultValue);
        const current = values();
        if (next.length === current.length && next.every((value, index) => value === current[index])) {
          return;
        }
        write(p.multiple === true ? [...next] : (next[0] ?? null), "reset");
      },
      focus: requestFocus,
      setFormDisabled(disabled) {
        if (get().formDisabled !== disabled) {
          set({ formDisabled: disabled });
        }
      },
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
    return api;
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
          activeValue: activeEntry?.option.value,
          activeIndex: activeEntry === undefined ? undefined : activeEntry.index,
          query: state.query,
          text: textOf(state, options),
          focusToken: state.focusToken,
          disabled: disabledOf(state, options),
          readOnly: options.readOnly === true,
          invalid: options.invalid === true,
          multiple: options.multiple === true,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "select",
          "data-state": open ? "open" : "closed",
          "data-open": attrFlag(open),
          "data-disabled": attrFlag(disabledOf(state, options)),
          "data-readonly": attrFlag(options.readOnly === true),
          "data-invalid": attrFlag(options.invalid === true),
          "data-multiple": attrFlag(options.multiple === true),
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
          disabledOf(current, opts),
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
            // wraps, so its part name is the plain `button`.
            "data-part": "button",
            "data-slot": "select-trigger",
            "aria-haspopup": "listbox",
            "aria-expanded": ariaFlag(open),
            // Only while the listbox exists: a combobox must not reference an
            // id that is not in the document.
            "aria-controls": open ? listboxId() : undefined,
            "aria-label":
              options.label === "" || options.label === undefined ? undefined : options.label,
            "aria-required": ariaTrue(options.required === true),
            disabled: options.disabled === true ? true : undefined,
            "data-value": selected.length === 0 ? undefined : selected.join(" "),
            "data-state": open ? "open" : "closed",
            "data-open": attrFlag(open),
            "data-disabled": attrFlag(disabledOf(state, options)),
            "data-readonly": attrFlag(options.readOnly === true),
            "data-invalid": attrFlag(options.invalid === true),
            "aria-readonly": ariaTrue(options.readOnly === true),
            "aria-invalid": ariaTrue(options.invalid === true),
            "data-placeholder": attrFlag(selected.length === 0),
          };
        },
        // With virtual focus, the trigger names the active option.
        live: (current, opts) => {
          const entry =
            opts.virtualFocus === true && opts.searchable !== true
              ? activeEntryOf(current, opts)
              : undefined;
          return {
            "aria-activedescendant":
              entry === undefined
                ? undefined
                : optionDomId(instanceIdOf(current, opts), entry.index),
          };
        },
        on: (_current, currentOptions, ctx) => ({
          click: () => {
            ctx.api.triggerClick();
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
          "data-placeholder": attrFlag(selectedValueOf(state).length === 0),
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
            "aria-selected": ariaFlag(optionSelected),
            "aria-disabled": ariaTrue(optionDisabled),
            "data-value": option.value,
            "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
            "data-selected": attrFlag(optionSelected),
            "data-disabled": attrFlag(optionDisabled),
            "data-slot": "select-item",
            "data-has-icon": attrFlag(option.icon !== undefined),
            // Focus moves to the options unless it stays on the trigger or in the search field.
            tabindex: keepsTrigger(options) ? undefined : -1,
          };
        },
        live: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const active = option !== undefined && highlightedOf(current, opts)?.option.value === option.value;
          return {
            "data-active": attrFlag(active),
            "data-highlighted": attrFlag(active),
          };
        },
        on: (_current, _options, ctx, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined || option.disabled === true) {
            return {};
          }
          return {
            click: (event) => ctx.api.select(option.value, event),
            pointermove: () => ctx.api.highlight(option.value),
          };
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
            "aria-selected": ariaFlag(all.checked),
            "aria-checked": all.checked ? "true" : all.indeterminate ? "mixed" : "false",
            "aria-disabled": ariaTrue(all.values.length === 0),
            "data-part": "all",
            "data-slot": "select-select-all",
            "data-state": all.checked
              ? "checked"
              : all.indeterminate
                ? "indeterminate"
                : "unchecked",
            "data-checked": attrFlag(all.checked),
            "data-indeterminate": attrFlag(all.indeterminate),
            "data-disabled": attrFlag(all.values.length === 0),
            tabindex: keepsTrigger(options) ? undefined : -1,
          };
        },
        live: (current) => {
          const active = current.active === SELECT_ALL;
          return {
            "data-active": attrFlag(active),
            "data-highlighted": attrFlag(active),
          };
        },
        on: (_current, _options, ctx) => ({
          click: (event) => ctx.api.toggleAll(event),
          pointermove: () => ctx.api.highlight(SELECT_ALL),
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
          // Focus on a row names no active descendant: the row has it.
          if (opts.listFocus === true) return { "aria-activedescendant": undefined };
          const entry = highlightedOf(current, opts);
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
        on: (_current, _options, ctx) => ({
          keydown: (event) => listKeyDown(event, ctx.api, false),
        }),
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
        live: (current) => ({ "data-modality": current.modality }),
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
          return (
            options.disabled !== true && index !== undefined && index < selectedValueOf(state).length
          );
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
      // With `required`, an input the form validates: empty, and so invalid,
      // while nothing is selected. A blocked submission focuses the trigger.
      validity: {
        tag: "input",
        when: () => options.required === true && options.disabled !== true,
        attrs: (): Record<string, AttrValue> => ({
          hidden: true,
          "aria-hidden": "true",
          tabindex: -1,
          required: true,
          form: options.form === undefined || options.form === "" ? undefined : options.form,
          value: values.join(","),
          "data-slot": "select-validity",
        }),
        on: (_current, _options, ctx) => ({
          invalid: () => ctx.api.focus(),
        }),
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
            ctx.api.clear(event);
          },
        }),
      },
    };
    return slots;
  },
  agent: {
    slot: ["root", "trigger", "content"],
    actions: {
      open: {},
      close: {},
      toggle: {},
      select: { args: { value: "string" } },
      clear: {},
      setQuery: { args: { query: "string" } },
      toggleAll: {},
    },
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
