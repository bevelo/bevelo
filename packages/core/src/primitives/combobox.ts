// A combobox on the headless kernel: a text input that filters a listbox, no
// DOM.
//
// The query and the visible text are deliberately different things. After a
// selection the input shows the option's
// label, but the panel must reopen showing every option rather than only the one
// whose label is in the field. `effectiveQuery` therefore treats "the text
// equals the selected label" as an empty query, and a cancelled edit (Escape,
// outside press) puts the selected label back. A host that controls `inputValue`
// keeps that decision: the primitive reports what the user typed and never
// overwrites a controlled value.
//
// What the primitive owns:
//
// - **The open machine and the selection.** Same transitions and guards as
//   select: a disabled combobox refuses to open, `onOpenChange` fires once per
//   real transition, a controlled `value` is never written locally, and a
//   controlled `inputValue` is reported but never copied into the text state.
// - **The filter.** `filter` is the host's predicate, asked the trimmed query;
//   the default is `filterItems` (foundation/lists), which folds accents so
//   "cafe" reaches "Café". An empty query is the whole list, never a filter that
//   happens to pass everything.
// - **The create row.** A typed value that is not already an option is offered
//   as `Create “…”`; pressing it reports `onCreate` before the selection, so a
//   list the host adds in response already contains the chosen option.
// - **The markup contract.** root, input, trigger, clear, label, value icon, the
//   panel (`content`), the list (`list`), `option` rows with their icon/label/
//   indicator, `group` wrappers and their labels, the create row, the empty
//   status and the polite status region.
//
// What it does not own, because the kernel has no element: focusing
// the input, the portal, the position binding and the dismissals. `focusToken`
// records when a gesture would have called `.focus()`; the adapter watches it.
//
// Selection is single-value here. Multi-value entry needs chips and a different
// keyboard contract, and pretending this component has it would hide that.
//
// @stable

import { reportTypedText } from "../bindings/typed-text";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import type { PopupPlacement, PositionOffset, Rect } from "../engines/positioning";
import { generateId } from "../id";
import {
  bindComboboxContent,
  bindComboboxInput,
  bindComboboxRoot,
  bindComboboxTrigger,
} from "../bindings/list-popup-behavior";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKeyStroke, inputValue, preventInputDefault } from "../kernel/input";
import { filterItems, listIntent } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import {
  firstEnabled,
  groupOptionSections,
  indexOptions,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection } from "./listbox-logic";
import { ariaFlag, ariaTrue, attrFlag } from "./internal-attrs";

/** A value report from the create row or a press. */
export type PrimitiveComboboxValueChange = (value: string) => void;

/** Why the panel opened or closed, or why the value changed. */
export type PrimitiveComboboxReason =
  | "escape-key"
  | "outside-press"
  | "tab"
  | "clear-press"
  | "item-press"
  | "imperative"
  | "input-change"
  | "input-commit"
  | "focus-out";

export type PrimitiveComboboxOptions = {
  /** The host's selected value. A present value makes selection controlled. */
  value?: string;
  /** What is selected when the host does not control it. */
  defaultValue?: string;
  /** Controlled panel state; leave out for the combobox to own it. */
  open?: boolean;
  /** Starting panel state when uncontrolled. */
  defaultOpen?: boolean;
  /** Controlled input text; leave out for the combobox to own it. */
  inputValue?: string;
  disabled?: boolean;
  /** Accessible name of the input. */
  label?: string;
  /** Renders a visible `<label>` for the input. */
  showLabel?: boolean;
  /** Renders the chevron trigger button beside the input. */
  trigger?: boolean;
  /** Renders the clear button while a value or query is present. */
  clearable?: boolean;
  /** Offers a `Create “…”` row for the typed text. */
  create?: boolean;
  /** Reports the text a create row would add. */
  onCreate?: (value: string) => void;
  /** Renders a check inside every selected row. */
  indicator?: boolean;
  /** Text for a polite live region in the panel. */
  status?: string;
  /** Copies the selected option's icon next to the input. */
  valueIcon?: boolean;
  /** Form field name: a named combobox submits its selected value. */
  name?: string;
  /** Id of a form elsewhere on the page that this combobox belongs to. */
  form?: string;
  /** Marks the field as required for assistive technology and validation styling. */
  required?: boolean;
  /** The candidates the panel filters. */
  options?: readonly ListboxOption[];
  /** Decides which candidates match the current query. */
  filter?: (option: ListboxOption, query: string) => boolean;
  /** Reports a chosen option. `details.reason` names the cause —
   * `"item-press"` for a picked option, `"clear-press"` for a clear,
   * `"input-commit"` for the create row's typed text, `"imperative"` — and
   * `details.cancel()` keeps the current value when the combobox owns it. */
  onChange?: (value: string | undefined, details: ChangeDetails<string>) => void;
  /** Reports the text the user typed or chose. */
  onInput?: PrimitiveComboboxValueChange;
  /** Reports a panel state change. `details.reason` names the cause —
   * `"escape-key"`, `"outside-press"`, `"tab"`, `"clear-press"`,
   * `"item-press"`, `"imperative"`, `"input-change"` or `"focus-out"` — and
   * `details.cancel()` keeps the current open when the combobox owns it. */
  onOpenChange?: (open: boolean, details: ChangeDetails<string>) => void;
  /** Id prefix for the input and listbox. A host value wins. */
  id?: string;
  /** A stable seed for generated ids, supplied by the adapter. */
  idSeed?: string;
  placement?: PopupPlacement;
  offset?: PositionOffset;
  alignOffset?: PositionOffset;
  padding?: number;
  boundary?: () => Rect | undefined;
  arrow?: () => HTMLElement | undefined;
  arrowPadding?: number;
};

export type PrimitiveComboboxState = {
  /** The uncontrolled panel state; the host's `open` wins when supplied. */
  open: boolean;
  /** The selection in effect: the host's value, or the uncontrolled copy. */
  value: string | undefined;
  /** The uncontrolled input text; the host's `inputValue` wins when supplied. */
  text: string;
  /** The active row's value, or the create row's sentinel. */
  active: string | undefined;
  /** Bumped whenever a gesture would move DOM focus. */
  focusToken: number;
  /** Whether the host has ever supplied `value`. */
  valueControlled: boolean;
  /** Whether the host has ever supplied `inputValue`. */
  textControlled: boolean;
  /** The last host `value` the text was synced from. */
  lastValue: string | undefined;
  /** The id this instance's ids are built from when the host gave none. */
  autoId: string;
};

export type PrimitiveComboboxApi = {
  /** The selected value in effect. */
  value(): string | undefined;
  /** The text the input currently shows. */
  inputValue(): string;
  isOpen(): boolean;
  open(event?: unknown): void;
  /** Closes and asks the adapter to focus the input. */
  close(reason?: PrimitiveComboboxReason, event?: unknown): void;
  /** Closes without asking for focus (outside press, Tab). */
  dismiss(reason?: PrimitiveComboboxReason, event?: unknown): void;
  /** Opens a closed panel and closes an open one without focus. */
  toggle(event?: unknown): void;
  /** Clears the value and the query, reporting the empty string. */
  clear(event?: unknown): void;
  /** Chooses a value through the same path a press takes. */
  choose(value: string, event?: unknown): void;
  /** Chooses the active row. */
  chooseActive(event?: unknown): void;
  /** Creates the typed value through the same path the create row takes. */
  createValue(event?: unknown): void;
  /** Moves the active row one step of the list's keyboard model. */
  moveActive(step: ListStep): void;
  /** Applies typed text: reports it, opens the panel and re-filters the rows. */
  typeText(text: string, event?: unknown): void;
  /** The text the input shows. */
  displayedText(): string;
  visible(): IndexedOption[];
  sections(): OptionSection[];
  nav(): IndexedOption[];
  activeValue(): string | undefined;
  activeEntry(): IndexedOption | undefined;
  /** The text a create row would add, or "" when no row is offered. */
  createText(): string;
  instanceId(): string;
  listboxId(): string;
  optionId(index: number): string;
};

/** A sentinel value for the create row, which has no host option. */
const CREATE = "\u0000create";


function instanceIdOf(state: PrimitiveComboboxState, options: PrimitiveComboboxOptions): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

function listboxIdOf(state: PrimitiveComboboxState, options: PrimitiveComboboxOptions): string {
  return instanceIdOf(state, options) + "-listbox";
}

function labelFor(value: string | undefined, options: readonly ListboxOption[] | undefined): string {
  if (value === undefined) {
    return "";
  }
  return (options ?? []).find((option) => option.value === value)?.label ?? "";
}

function currentValueOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): string | undefined {
  return options.value !== undefined ? options.value : state.value;
}

function displayedTextOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): string {
  return options.inputValue !== undefined ? options.inputValue : state.text;
}

/** The text the filter uses: a field that shows the selected label is not a
 * query, it is an idle combobox. */
function effectiveQueryOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): string {
  const text = displayedTextOf(state, options);
  const label = labelFor(currentValueOf(state, options), options.options);
  return text === label ? "" : text;
}

let cachedComboRaw: readonly ListboxOption[] | undefined;
let cachedComboIndexed: IndexedOption[] | undefined;
let cachedComboSectionsRaw: readonly ListboxOption[] | undefined;
let cachedComboSections: OptionSection[] | undefined;

function indexedComboOptions(options: PrimitiveComboboxOptions): IndexedOption[] {
  const raw = options.options ?? [];
  if (cachedComboIndexed !== undefined && cachedComboRaw === raw) {
    return cachedComboIndexed;
  }
  const indexed = indexOptions(raw);
  cachedComboRaw = raw;
  cachedComboIndexed = indexed;
  return indexed;
}

let cachedComboFilterOptions: readonly ListboxOption[] | undefined;
let cachedComboFilterQuery: string | undefined;
let cachedComboFilterFn: PrimitiveComboboxOptions["filter"] | undefined;
let cachedComboFilterResult: IndexedOption[] | undefined;

function filterEntriesOf(
  _state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
  rawQuery: string,
): IndexedOption[] {
  const rawOptions = options.options ?? [];
  const query = rawQuery.trim();
  const filter = options.filter;
  if (
    cachedComboFilterResult !== undefined &&
    cachedComboFilterOptions === rawOptions &&
    cachedComboFilterQuery === query &&
    cachedComboFilterFn === filter
  ) {
    return cachedComboFilterResult;
  }
  const all = indexedComboOptions(options);
  const result =
    query === ""
      ? all
      : filter === undefined
        ? filterItems(all, query, (entry) => entry.option.label)
        : all.filter((entry) => filter(entry.option, query));
  cachedComboFilterOptions = rawOptions;
  cachedComboFilterQuery = query;
  cachedComboFilterFn = filter;
  cachedComboFilterResult = result;
  return result;
}

function visibleOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): IndexedOption[] {
  return filterEntriesOf(state, options, effectiveQueryOf(state, options));
}

/** The text a create row would add, or "" when the row is not offered. */
function createTextOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): string {
  if (options.create !== true) {
    return "";
  }
  const query = displayedTextOf(state, options).trim();
  if (query === "") {
    return "";
  }
  // A row that only repeats an existing choice is not a create row.
  const exists = (options.options ?? []).some(
    (option) =>
      option.value === query || option.label.toLowerCase() === query.toLowerCase(),
  );
  return exists ? "" : query;
}

function createEntryOf(text: string): IndexedOption {
  return { option: { value: CREATE, label: `Create “${text}”` }, index: -1 };
}

let cachedComboNavEntries: IndexedOption[] | undefined;
let cachedComboNavCreate: string | undefined;
let cachedComboNavResult: IndexedOption[] | undefined;

/** The rows the keyboard walks, with the create row after the matches. */
function navOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): IndexedOption[] {
  const entries = visibleOf(state, options);
  const createText = createTextOf(state, options);
  if (
    cachedComboNavResult !== undefined &&
    cachedComboNavEntries === entries &&
    cachedComboNavCreate === createText
  ) {
    return cachedComboNavResult;
  }
  const result = createText === "" ? entries : [...entries, createEntryOf(createText)];
  cachedComboNavEntries = entries;
  cachedComboNavCreate = createText;
  cachedComboNavResult = result;
  return result;
}

function openOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): boolean {
  if (options.disabled === true) {
    return false;
  }
  return options.open ?? state.open;
}

let cachedComboActiveOpen = false;
let cachedComboActiveNav: readonly IndexedOption[] | undefined;
let cachedComboActiveId: string | undefined;
let cachedComboActiveEntry: IndexedOption | undefined;

function activeEntryOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): IndexedOption | undefined {
  const isOpen = openOf(state, options);
  if (!isOpen) {
    return undefined;
  }
  const nav = navOf(state, options);
  if (
    cachedComboActiveOpen &&
    cachedComboActiveNav === nav &&
    cachedComboActiveId === state.active
  ) {
    return cachedComboActiveEntry;
  }
  const index = resolveActive(nav, state.active);
  const entry = index === undefined ? undefined : nav[index];
  cachedComboActiveOpen = true;
  cachedComboActiveNav = nav;
  cachedComboActiveId = state.active;
  cachedComboActiveEntry = entry;
  return entry;
}

function optionAt(
  options: PrimitiveComboboxOptions,
  index: number | undefined,
): ListboxOption | undefined {
  return index === undefined ? options.options?.[0] : options.options?.[index];
}

function groupAt(
  options: PrimitiveComboboxOptions,
  index: number | undefined,
): OptionSection | undefined {
  const raw = options.options ?? [];
  if (cachedComboSections === undefined || cachedComboSectionsRaw !== raw) {
    cachedComboSections = groupOptionSections(indexedComboOptions(options));
    cachedComboSectionsRaw = raw;
  }
  return cachedComboSections[index ?? 0];
}

function selectedOptionOf(
  state: PrimitiveComboboxState,
  options: PrimitiveComboboxOptions,
): ListboxOption | undefined {
  const value = currentValueOf(state, options);
  return value === undefined
    ? undefined
    : (options.options ?? []).find((option) => option.value === value);
}

/** The input's key model. `homeEnd` follows the panel: a closed field owns Home
 * and End for its caret; an open list owns them for the highlight. */
function inputKeyDown(
  event: unknown,
  options: PrimitiveComboboxOptions,
  api: PrimitiveComboboxApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || options.disabled === true) {
    return;
  }
  const open = api.isOpen();
  const key = stroke.key;
  const intent = listIntent(stroke, { homeEnd: open });
  if (intent === undefined) {
    if (key === "Escape") {
      if (!open) {
        return;
      }
      preventInputDefault(event);
      api.close("escape-key", event);
      return;
    }
    if (key === "Tab" && open) {
      api.dismiss("tab", event);
    }
    return;
  }
  if (intent.kind === "type") {
    // The field types it.
    return;
  }
  if (intent.kind === "activate") {
    if (key === " " || key === "Spacebar") {
      // A space in a combobox's field is a space in its query; only a list with
      // real focus activates on one.
      return;
    }
    preventInputDefault(event);
    if (!open) {
      api.open(event);
      return;
    }
    api.chooseActive(event);
    return;
  }
  // A move. Closed, only an arrow opens the panel; Home, End and the page keys
  // need a list on screen to move through and stay unclaimed.
  if (!open) {
    if (key !== "ArrowDown" && key !== "ArrowUp") {
      return;
    }
    preventInputDefault(event);
    api.open(event);
    if (key === "ArrowUp") {
      api.moveActive("last");
    }
    return;
  }
  preventInputDefault(event);
  api.moveActive(intent.step);
}

function inputHandler(
  event: unknown,
  options: PrimitiveComboboxOptions,
  api: PrimitiveComboboxApi,
): void {
  const value = inputValue(event);
  if (value === undefined || options.disabled === true) {
    return;
  }
  reportTypedText(event, () => api.typeText(value, event), api.displayedText, options.inputValue !== undefined);
}

export const comboboxPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveComboboxOptions,
  PrimitiveComboboxState,
  PrimitiveComboboxApi
>({
  name: "combobox",
  defaults: {
    disabled: false,
    label: "",
    showLabel: false,
    trigger: false,
    clearable: false,
    create: false,
    indicator: false,
    valueIcon: false,
    options: [],
    defaultOpen: false,
    placement: "bottom",
    offset: 8,
  },
  options: {
    value: "value",
    defaultValue: "value",
    open: "boolean",
    defaultOpen: "boolean",
    inputValue: "string",
    disabled: "boolean",
    label: "string",
    showLabel: "boolean",
    trigger: "boolean",
    clearable: "boolean",
    create: "boolean",
    onCreate: "callback",
    indicator: "boolean",
    status: "string",
    valueIcon: "boolean",
    name: "string",
    form: "string",
    required: "boolean",
    options: "value",
    filter: "callback",
    placement: "string",
    offset: "value",
    alignOffset: "value",
    padding: "value",
    boundary: "value",
    arrow: "callback",
    arrowPadding: "number",
    onChange: "callback",
    onInput: "callback",
    onOpenChange: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  controlled: ["value", "open"],
  state: (options) => {
    const initialValue = options.value !== undefined ? options.value : options.defaultValue;
    return {
      open: (options.open ?? options.defaultOpen === true) === true && options.disabled !== true,
      value: initialValue,
      text: labelFor(initialValue, options.options),
      active: undefined,
      focusToken: 0,
      valueControlled: options.value !== undefined,
      textControlled: options.inputValue !== undefined,
      lastValue: options.value,
      autoId:
        options.id !== undefined && options.id !== "" ? "" : generateId("combobox", options.idSeed),
    };
  },
  sync: (options, state) => {
    const next: Partial<PrimitiveComboboxState> = {};
    if (options.value !== undefined && !state.valueControlled) {
      next.valueControlled = true;
    }
    if (options.inputValue !== undefined && !state.textControlled) {
      next.textControlled = true;
    }
    // A controlled value that changes from outside replaces the label in the
    // field; an uncontrolled one already wrote it when it was chosen.
    if (options.value !== state.lastValue) {
      next.lastValue = options.value;
      if (options.inputValue === undefined) {
        next.text = labelFor(options.value, options.options);
      }
    }
    return Object.keys(next).length === 0 ? undefined : next;
  },
  api: ({ get, set, options, emit, notify }) => {
    const values = (): string | undefined => currentValueOf(get(), options());
    const text = (): string => displayedTextOf(get(), options());
    const instanceId = (): string => instanceIdOf(get(), options());
    const rawOpen = (): boolean => options().open ?? get().open;

    const setActive = (value: string | undefined): void => {
      if (get().active !== value) {
        set({ active: value });
      }
    };


    const detailsFor = (reason: PrimitiveComboboxReason, event?: unknown): ChangeDetails<string> =>
      createDetails({ reason, ...(event === undefined ? {} : { event }) });

    const openPanel = (reason: PrimitiveComboboxReason, event?: unknown): void => {
      const p = options();
      if (p.disabled === true || rawOpen()) {
        return;
      }
      const details = detailsFor(reason, event);
      emit("onOpenChange", true, details);
      // A controlled combobox reports and nothing else; its open comes from the
      // host's props. An uncontrolled one honors the host's cancel.
      if (p.open !== undefined) {
        return;
      }
      if (details.canceled) {
        return;
      }
      const nav = navOf(get(), p);
      const index = firstEnabled(nav);
      set({
        open: true,
        active: index === undefined ? undefined : nav[index]?.option.value,
      });
    };

    /** Closes and restores the selected label; focus is requested when asked. */
    const closeWithoutChoosing = (
      focus: boolean,
      reason: PrimitiveComboboxReason,
      event?: unknown,
    ): void => {
      const p = options();
      const was = rawOpen();
      // A close that changes nothing is not a transition, so it is not reported.
      if (was) {
        const details = detailsFor(reason, event);
        emit("onOpenChange", false, details);
        // A controlled combobox reports and nothing else; its open comes from
        // the host's props. An uncontrolled one honors the host's cancel.
        if (p.open !== undefined || details.canceled) {
          return;
        }
      }
      set({
        open: false,
        active: undefined,
        ...(get().textControlled === true || p.inputValue !== undefined
          ? {}
          : { text: labelFor(currentValueOf(get(), p), p.options) }),
        focusToken: get().focusToken + (focus ? 1 : 0),
      });
      if (get().textControlled === true || p.inputValue !== undefined) {
        // A controlled field shows the host's text, not the abandoned edit. The
        // primitive cannot touch the node; the notify makes the adapter reassert
        // the bound value against the DOM one.
        notify();
      }
    };

    const writeValue = (
      value: string,
      reason: PrimitiveComboboxReason,
      event?: unknown,
    ): void => {
      const p = options();
      if (p.disabled === true) {
        return;
      }
      const details = detailsFor(reason, event);
      emit("onChange", value, details);
      // A controlled value reports and nothing else; the host's prop is the
      // truth. An uncontrolled one honors the host's cancel.
      if (p.value !== undefined) {
        return;
      }
      if (details.canceled) {
        return;
      }
      set({ value });
    };

    const choose = (option: ListboxOption, event?: unknown): void => {
      const p = options();
      if (p.disabled === true) {
        return;
      }
      if (option.value === CREATE) {
        createValue(event);
        return;
      }
      if (option.disabled === true) {
        return;
      }
      const previousText = displayedTextOf(get(), p);
      const changed = currentValueOf(get(), p) !== option.value;
      if (changed) {
        writeValue(option.value, "item-press", event);
      }
      const was = rawOpen();
      // Choosing always restores the label and keeps focus; whether the panel
      // itself closes is the host's call on a controlled `open`, and a cancelled
      // close leaves it open.
      let keepOpen = false;
      if (was) {
        const details = detailsFor("item-press", event);
        emit("onOpenChange", false, details);
        keepOpen = p.open !== undefined || details.canceled;
      }
      set({
        ...(keepOpen ? {} : { open: false }),
        active: undefined,
        ...(get().textControlled === true || p.inputValue !== undefined
          ? {}
          : { text: option.label }),
        focusToken: get().focusToken + 1,
      });
      if (p.inputValue === undefined && get().textControlled !== true && previousText !== option.label) {
        emit("onInput", option.label);
      }
    };

    const createValue = (event?: unknown): void => {
      const p = options();
      const createText = createTextOf(get(), p);
      if (p.disabled === true || createText === "") {
        return;
      }
      const was = rawOpen();
      let keepOpen = false;
      if (was) {
        const details = detailsFor("input-commit", event);
        emit("onOpenChange", false, details);
        keepOpen = p.open !== undefined || details.canceled;
      }
      set({
        ...(keepOpen ? {} : { open: false }),
        active: undefined,
        ...(get().textControlled === true || p.inputValue !== undefined
          ? {}
          : { text: createText }),
        focusToken: get().focusToken + 1,
      });
      // The host hears about the new value before it hears the selection, so a
      // list it adds in response already contains the chosen option.
      emit("onCreate", createText);
      writeValue(createText, "input-commit", event);
    };

    const clear = (event?: unknown): void => {
      const p = options();
      if (p.disabled === true) {
        return;
      }
      setActive(undefined);
      const details = detailsFor("clear-press", event);
      emit("onInput", "");
      emit("onChange", "", details);
      set({
        ...(get().textControlled === true || p.inputValue !== undefined ? {} : { text: "" }),
        ...(p.value !== undefined || details.canceled ? {} : { value: undefined }),
        focusToken: get().focusToken + 1,
      });
      if (get().textControlled === true || p.inputValue !== undefined) {
        notify();
      }
    };

    const moveActive = (step: ListStep): void => {
      const nav = navOf(get(), options());
      const index = moveEnabled(nav, resolveActive(nav, get().active), step);
      const entry = index === undefined ? undefined : nav[index];
      if (entry !== undefined) {
        setActive(entry.option.value);
      }
    };

    const chooseActive = (event?: unknown): void => {
      const nav = navOf(get(), options());
      const index = resolveActive(nav, get().active);
      const entry = index === undefined ? undefined : nav[index];
      if (entry !== undefined) {
        choose(entry.option, event);
      }
    };

    return {
      value() {
        return values();
      },
      inputValue() {
        return text();
      },
      isOpen() {
        return openOf(get(), options());
      },
      open(event?: unknown) {
        openPanel("imperative", event);
      },
      close(reason: PrimitiveComboboxReason = "imperative", event?: unknown) {
        closeWithoutChoosing(true, reason, event);
      },
      dismiss(reason: PrimitiveComboboxReason = "imperative", event?: unknown) {
        closeWithoutChoosing(false, reason, event);
      },
      toggle(event?: unknown) {
        if (openOf(get(), options())) {
          closeWithoutChoosing(false, "imperative", event);
        } else {
          openPanel("imperative", event);
        }
      },
      clear,
      choose(value, event?: unknown) {
        const option = (options().options ?? []).find(
          (candidate) => candidate.value === value,
        );
        if (option !== undefined) {
          choose(option, event);
        }
      },
      chooseActive,
      createValue,
      moveActive,
      typeText(typed, event?: unknown) {
        const p = options();
        if (p.disabled === true) {
          return;
        }
        const controlled = get().textControlled === true || p.inputValue !== undefined;
        if (!controlled) {
          set({ text: typed });
        }
        emit("onInput", typed);
        if (!openOf(get(), p)) {
          openPanel("input-change", event);
        }
        const entries = filterEntriesOf(get(), p, typed);
        const index = firstEnabled(entries);
        setActive(index === undefined ? undefined : entries[index]?.option.value);
        if (controlled) {
          // The DOM has the typed character; the host's value did not change.
          // Notifying makes the adapter write the controlled text back.
          notify();
        }
      },
      displayedText() {
        return text();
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
      createText() {
        return createTextOf(get(), options());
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
    const instanceId = (): string => instanceIdOf(state, options);
    const listboxId = (): string => listboxIdOf(state, options);
    const activeEntry = activeEntryOf(state, options);
    const visible = visibleOf(state, options);
    const createText = createTextOf(state, options);
    const current = currentValueOf(state, options);
    const text = displayedTextOf(state, options);
    const selectedOption = selectedOptionOf(state, options);

    const slots: Record<
      string,
      SlotDefinition<PrimitiveComboboxOptions, PrimitiveComboboxState, PrimitiveComboboxApi>
    > = {
      root: {
        tag: "div",
        state: () => ({
          open,
          requestedOpen: options.open ?? state.open,
          value: current,
          text,
          focusToken: state.focusToken,
          activeValue: state.active,
          activeIndex: activeEntry === undefined ? undefined : activeEntry.index,
          disabled: options.disabled === true,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "combobox",
          "data-state": open ? "open" : "closed",
          "data-disabled": attrFlag(options.disabled === true),
          "data-value": current ?? "",
        }),
        bind: (el, ctx) => bindComboboxRoot(el, ctx),
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) => {
          if (address.scope === "item") {
            return optionAt(options, address.index)?.icon !== undefined;
          }
          return options.valueIcon === true && selectedOption?.icon !== undefined;
        },
        state: (_current, _options, address) => ({
          value:
            address.scope === "item"
              ? optionAt(options, address.index)?.value
              : current,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> =>
          address.scope === "item"
            ? {
                "data-part": "icon",
                "data-slot": "combobox-item-icon",
                "aria-hidden": "true",
              }
            : {
                "data-part": "icon",
                "data-slot": "combobox-value-icon",
                "aria-hidden": "true",
              },
      },
      label: {
        tag: "label",
        when: (_current, _options, address) => {
          if (address.scope === "group") {
            return groupAt(options, address.index)?.group !== undefined;
          }
          if (address.scope === "item") {
            return optionAt(options, address.index) !== undefined;
          }
          return options.showLabel === true && (options.label ?? "") !== "";
        },
        state: (_current, _options, address) => ({
          label:
            address.scope === "group"
              ? groupAt(options, address.index)?.group
              : address.scope === "item"
                ? optionAt(options, address.index)?.label
                : options.label,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          if (address.scope === "group") {
            return {
              "data-part": "label",
              "data-slot": "combobox-group-label",
              "aria-hidden": "true",
            };
          }
          if (address.scope === "item") {
            return { "data-part": "label", "data-slot": "combobox-item-text" };
          }
          return {
            id: instanceId() + "-label",
            for: instanceId() + "-input",
            "data-part": "label",
            "data-slot": "combobox-label",
            "data-disabled": attrFlag(options.disabled === true),
          };
        },
      },
      input: {
        tag: "input",
        role: "combobox",
        state: () => ({ text, activeValue: state.active }),
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          role: "combobox",
          id: options.showLabel === true ? instanceId() + "-input" : undefined,
          autocomplete: "off",
          value: text,
          disabled: options.disabled === true ? true : undefined,
          required: options.required === true ? true : undefined,
          "aria-required": ariaTrue(options.required === true),
          "aria-label":
            options.label === "" || options.label === undefined ? undefined : options.label,
          "aria-expanded": ariaFlag(open),
          // The listbox only exists while the popup is open, so the id
          // reference to it does too.
          "aria-controls": open ? listboxId() : undefined,
          "aria-autocomplete": "list",
          "data-disabled": attrFlag(options.disabled === true),
          "data-state": open ? "open" : "closed",
          "data-slot": "combobox-input",
        }),
        live: (currentState, opts) => {
          const entry = activeEntryOf(currentState, opts);
          return {
            "aria-activedescendant":
              entry === undefined
                ? undefined
                : optionDomId(instanceIdOf(currentState, opts), entry.index),
          };
        },
        on: (_current, currentOptions, ctx) => ({
          input: (event) => inputHandler(event, currentOptions, ctx.api),
          keydown: (event) => inputKeyDown(event, currentOptions, ctx.api),
          click: (event) => {
            if (!ctx.api.isOpen()) {
              ctx.api.open(event);
            }
          },
        }),
        bind: (el, ctx) => bindComboboxInput(el, ctx),
      },
      // The form carrier: the selected value, not the input text, is what a
      // form submits. It is hidden and out of the tab order; the visible input
      // carries the accessible required state.
      carrier: {
        tag: "input",
        attrs: (current): Record<string, AttrValue> => ({
          type: "hidden",
          name: options.name === undefined || options.name === "" ? undefined : options.name,
          form: options.form === undefined || options.form === "" ? undefined : options.form,
          value: current.value ?? "",
          "data-slot": "combobox-carrier",
        }),
      },
      trigger: {
        tag: "button",
        when: () => options.trigger === true,
        state: () => ({ open }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          tabindex: -1,
          "aria-label":
            options.label === "" || options.label === undefined
              ? "Show options"
              : `Show ${options.label} options`,
          "aria-expanded": ariaFlag(open),
          "aria-controls": open ? listboxId() : undefined,
          disabled: options.disabled === true ? true : undefined,
          "data-part": "trigger",
          "data-slot": "combobox-trigger",
          "data-state": open ? "open" : "closed",
          "data-disabled": attrFlag(options.disabled === true),
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => ctx.api.toggle(event),
        }),
        bind: (el, ctx) => bindComboboxTrigger(el, ctx),
      },
      clear: {
        tag: "button",
        selects: (currentState, opts) => [
          opts.clearable === true &&
            opts.disabled !== true &&
            (currentValueOf(currentState, opts) !== undefined ||
              displayedTextOf(currentState, opts) !== ""),
        ],
        when: () =>
          options.clearable === true &&
          options.disabled !== true &&
          (current !== undefined || text !== ""),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          tabindex: -1,
          "aria-label": "Clear",
          disabled: options.disabled === true ? true : undefined,
          "data-part": "clear",
          "data-slot": "combobox-clear",
        }),
        on: (_current, _options, ctx) => ({
          click: (event) => ctx.api.clear(event),
        }),
      },
      content: {
        tag: "div",
        portal: true,
        selects: (currentState, opts) => [
          openOf(currentState, opts),
          opts.placement,
          opts.offset,
          opts.alignOffset,
          opts.padding,
          opts.boundary,
          opts.arrow,
          opts.arrowPadding,
        ],
        when: () => open,
        state: () => ({ open }),
        attrs: (): Record<string, AttrValue> => ({
          "data-combobox-panel": "",
          "data-state": "open",
          "data-slot": "combobox-content",
        }),
        bind: (el, ctx) => bindComboboxContent(el, ctx),
      },
      list: {
        tag: "div",
        role: "listbox",
        when: () => open,
        state: () => ({ open, count: visible.length }),
        attrs: (): Record<string, AttrValue> => ({
          role: "listbox",
          id: listboxId(),
          tabindex: -1,
          "aria-label":
            options.label === "" || options.label === undefined ? undefined : options.label,
          "data-slot": "combobox-list",
          "data-count": visible.length,
          "data-has-icons":
            (options.options ?? []).some((option) => option.icon !== undefined)
              ? ""
              : undefined,
        }),
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) => groupAt(options, address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          group: groupAt(options, address.index)?.group,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "combobox-group",
          "aria-label": groupAt(options, address.index)?.group,
        }),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (currentState, opts, address) => {
          const option = optionAt(opts, address.index);
          const selectedValue = currentValueOf(currentState, opts);
          return [
            openOf(currentState, opts),
            option?.value,
            option?.label,
            option?.disabled === true,
            option?.icon,
            option !== undefined && selectedValue === option.value,
            instanceIdOf(currentState, opts),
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
            selected: option !== undefined && current === option.value,
            active: option !== undefined && activeEntry?.option.value === option.value,
          };
        },
        attrs: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined) {
            return {};
          }
          const optionDisabled = option.disabled === true;
          const optionSelected = current === option.value;
          return {
            role: "option",
            id: optionDomId(instanceId(), address.index ?? 0),
            "aria-selected": ariaFlag(optionSelected),
            "aria-disabled": ariaTrue(optionDisabled),
            "data-value": option.value,
            "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
            "data-selected": attrFlag(optionSelected),
            "data-disabled": attrFlag(optionDisabled),
            "data-slot": "combobox-item",
            "data-has-icon": attrFlag(option.icon !== undefined),
          };
        },
        live: (currentState, opts, address) => {
          const option = optionAt(opts, address.index);
          const isOpen = openOf(currentState, opts);
          const isActive =
            isOpen &&
            option !== undefined &&
            activeEntryOf(currentState, opts)?.option.value === option.value;
          return {
            "data-active": attrFlag(isActive),
            "data-highlighted": attrFlag(isActive),
          };
        },
        on: (_current, _options, ctx, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined || option.disabled === true) {
            return {};
          }
          return { click: (event) => ctx.api.choose(option.value, event) };
        },
      },
      indicator: {
        tag: "span",
        when: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          return (
            options.indicator === true &&
            option !== undefined &&
            current === option.value
          );
        },
        state: (_current, _options, address) => ({
          value: optionAt(options, address.index)?.value,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "indicator",
          "data-slot": "combobox-item-indicator",
          "data-selected": "",
          "aria-hidden": "true",
        }),
      },
      create: {
        tag: "div",
        role: "option",
        selects: (currentState, opts) => [
          createTextOf(currentState, opts),
          openOf(currentState, opts),
          instanceIdOf(currentState, opts),
        ],
        when: () => createText !== "",
        state: () => ({
          text: createText,
          active: state.active === CREATE,
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "option",
          id: optionDomId(instanceId(), -1),
          "aria-selected": "false",
          "data-part": "create",
          "data-slot": "combobox-create",
        }),
        live: (currentState, opts) => {
          const isActive = openOf(currentState, opts) && currentState.active === CREATE;
          return {
            "data-active": attrFlag(isActive),
            "data-highlighted": attrFlag(isActive),
          };
        },
        on: (_current, _options, ctx) => ({
          click: (event) => ctx.api.createValue(event),
        }),
      },
      empty: {
        tag: "div",
        role: "status",
        when: () => visible.length === 0,
        attrs: (): Record<string, AttrValue> => ({
          role: "status",
          "data-empty": "",
          "data-slot": "combobox-empty",
        }),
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
          "data-slot": "combobox-status",
        }),
      },
    };
    return slots;
  },
  agent: {
    slot: ["root", "input", "content"],
    actions: {
      open: {},
      close: {},
      toggle: {},
      choose: { args: { value: "string" } },
      clear: {},
      typeText: { args: { text: "string" } },
      createValue: {},
    },
    contract: ({ api }) => ({
      state: () => api.value() ?? api.inputValue(),
      restore: (value) => {
        if (value === "") {
          api.clear();
          return true;
        }
        api.choose(value);
        return true;
      },
    }),
  },
});
