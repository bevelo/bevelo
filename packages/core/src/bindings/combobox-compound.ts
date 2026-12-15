// The composed combobox as one behavior object every adapter shares: the host
// writes the input, the rows, the chips and the select-all row; the adapter
// renders them from this object's readers and routes their gestures into it.
//
// It keeps the fields the host leaves uncontrolled, the rows that registered,
// and the ids that tie the input to the list. `comboboxStep` decides what a
// gesture means; this module applies the reports in order (the field first,
// then `onReport`) and notifies subscribers once per gesture, so an adapter
// re-renders once however many callbacks fired.
//
// Rows register as they mount and are ordered by their position in the
// document, not by registration, so a row inserted later between two others
// is reached by the arrows where it is drawn.
//
// Internal module: not a public subpath.

import { notifyListeners } from "@bevelo/runtime/store";
import { comboboxLimitReached, comboboxMatcher, comboboxSelectAllState, comboboxStep, comboboxValueList } from "../primitives/combobox-logic";
import type {
  ComboboxCommand,
  ComboboxEntry,
  ComboboxFilterSpec,
  ComboboxPolicy,
  ComboboxReport,
  ComboboxSnapshot,
  ComboboxStep,
} from "../primitives/combobox-logic";
import type { ListboxOption } from "../primitives/listbox";
import type { OptionSection } from "../primitives/listbox-logic";

/** The host's props as the composed combobox reads them on every gesture. */
export interface ComboboxCompoundProps {
  /** Controlled selection; `undefined` leaves it to the combobox. */
  readonly value?: string | readonly string[] | null | undefined;
  readonly open?: boolean | undefined;
  readonly inputValue?: string | undefined;
  readonly multiple?: boolean | undefined;
  readonly maxSelected?: number | undefined;
  readonly allowCustomValue?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  /** Defaults to `true`. */
  readonly loop?: boolean | undefined;
  readonly itemToLabel?: ((value: string) => string) | undefined;
  readonly filter?: ComboboxFilterSpec | undefined;
}

/** Where an uncontrolled combobox starts. */
export interface ComboboxCompoundInit {
  readonly defaultValue?: string | readonly string[] | null | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly defaultQuery?: string | undefined;
  readonly multiple?: boolean | undefined;
  readonly itemToLabel?: ((value: string) => string) | undefined;
}

/** What one row reads to render itself. */
export interface ComboboxItemState {
  readonly selected: boolean;
  readonly highlighted: boolean;
  /** Disabled by the host, or unselected while the selection is full. */
  readonly disabled: boolean;
  readonly maxReached: boolean;
}

/** The imperative surface a composed combobox hands its controller. */
export interface ComboboxCompoundApi {
  value(): string | undefined;
  getValue(): string | string[] | undefined;
  setValue(value: string | readonly string[] | null): void;
  inputValue(): string;
  displayedText(): string;
  setQuery(query: string): void;
  typeText(text: string): void;
  isOpen(): boolean;
  open(): void;
  close(): void;
  dismiss(): void;
  toggle(): void;
  clear(): void;
  choose(value: string): void;
  chooseActive(): void;
  /** The composed path has no create row of its own: `ComboboxCreate` is the host's. */
  createValue(): void;
  createText(): string;
  /** Moves the highlight one row down (`1`) or up (`-1`), as the arrows do. */
  moveActive(step: number | "first" | "last"): void;
  activeValue(): string | undefined;
  /** The rows the query leaves, in document order, as indexed options. */
  visible(): { option: ListboxOption; index: number }[];
  nav(): { option: ListboxOption; index: number }[];
  sections(): OptionSection[];
  activeEntry(): { option: ListboxOption; index: number } | undefined;
  instanceId(): string;
  listboxId(): string;
  optionId(index: number): string;
  focus(): void;
}

/** A registered row's handle. */
export interface ComboboxRowRegistration {
  /** The row's DOM id, for `aria-activedescendant`. */
  readonly id: string;
  /** Replaces the row's label, keywords or disabled flag. */
  update(entry: ComboboxEntry): void;
  dispose(): void;
}

/** The composed combobox's behavior object. */
export interface ComboboxCompound {
  values(): readonly string[];
  /** The single value, or the first of a multiple selection. */
  value(): string | undefined;
  isOpen(): boolean;
  query(): string;
  activeValue(): string | undefined;
  /** The highlighted row's DOM id while the panel is open. */
  activeId(): string | undefined;
  multiple(): boolean;
  disabled(): boolean;
  readOnly(): boolean;
  maxSelected(): number | undefined;
  labelFor(value: string): string;
  labels(): readonly string[];
  matches(entry: ComboboxEntry): boolean;
  /** Enabled rows the query leaves, in document order. */
  visible(): readonly ComboboxEntry[];
  matchingCount(): number;
  itemState(value: string, disabled?: boolean): ComboboxItemState;
  selectAllState(): { readonly checked: boolean; readonly indeterminate: boolean };
  readonly inputId: string;
  readonly listId: string;
  /** Applies a gesture or call; the adapter prevents a key's default when `handled`. */
  dispatch(command: ComboboxCommand): ComboboxStep;
  /** A key pressed in the field. Returns whether it was handled. */
  key(name: string): boolean;
  /** Every enabled registered row, selected or chosen by select-all. */
  selectAll(): void;
  register(entry: ComboboxEntry, element: () => Element | null | undefined): ComboboxRowRegistration;
  api(focus: () => void): ComboboxCompoundApi;
  subscribe(listener: () => void): () => void;
}

interface Row {
  entry: ComboboxEntry;
  readonly id: string;
  readonly element: () => Element | null | undefined;
}

/** Compares two rows by where their elements sit; a row without one goes last. */
function documentOrder(a: Row, b: Row): number {
  const left = a.element();
  const right = b.element();
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  if (left === right) return 0;
  return left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/**
 * Creates the behavior for one composed combobox. `read` returns the host's
 * current props; `onReport` hears every report after the field it names is
 * written, in `comboboxStep`'s order.
 */
export function createComboboxCompound(options: {
  readonly id: string;
  readonly init: ComboboxCompoundInit;
  readonly read: () => ComboboxCompoundProps;
  readonly onReport: (report: ComboboxReport) => void;
}): ComboboxCompound {
  const { read, onReport, init } = options;
  const listeners = new Set<() => void>();
  const rows = new Map<string, Row>();
  const knownLabels = new Map<string, string>();
  let rowSeed = 0;

  const labelFor = (value: string): string =>
    read().itemToLabel?.(value) ?? init.itemToLabel?.(value) ?? knownLabels.get(value) ?? value;

  let ownValues = [...comboboxValueList(init.defaultValue)];
  let ownOpen = init.defaultOpen === true;
  let ownQuery =
    init.defaultQuery !== undefined && init.defaultQuery !== ""
      ? init.defaultQuery
      : init.multiple !== true && typeof init.defaultValue === "string" && init.defaultValue !== ""
        ? labelFor(init.defaultValue)
        : "";
  let active: string | undefined;

  const values = (): readonly string[] => {
    const given = read().value;
    return given === undefined ? ownValues : comboboxValueList(given);
  };
  const isOpen = (): boolean => read().open ?? ownOpen;
  const query = (): string => read().inputValue ?? ownQuery;

  const policy = (): ComboboxPolicy => {
    const props = read();
    return {
      multiple: props.multiple === true,
      maxSelected: props.maxSelected,
      allowCustomValue: props.allowCustomValue === true,
      disabled: props.disabled === true,
      readOnly: props.readOnly === true,
      loop: props.loop !== false,
      labelFor,
    };
  };
  const snapshot = (): ComboboxSnapshot => ({ values: values(), open: isOpen(), query: query(), active });

  const notify = (): void => {
    notifyListeners(listeners);
  };

  const matches = (entry: ComboboxEntry): boolean => {
    const text = query();
    return text === "" || comboboxMatcher(read().filter)(entry, text);
  };
  const ordered = (): Row[] => [...rows.values()].sort(documentOrder);
  const visible = (): ComboboxEntry[] =>
    ordered()
      .map((row) => row.entry)
      .filter((entry) => entry.disabled !== true && matches(entry));

  const apply = (report: ComboboxReport): void => {
    const props = read();
    switch (report.kind) {
      case "value":
        if (props.value === undefined) ownValues = [...report.values];
        break;
      case "open":
        if (props.open === undefined) ownOpen = report.open;
        break;
      case "query":
        if (props.inputValue === undefined) ownQuery = report.query;
        break;
      case "highlight":
        active = report.value;
        break;
    }
    onReport(report);
  };

  const dispatch = (command: ComboboxCommand): ComboboxStep => {
    const step = comboboxStep(snapshot(), command, policy());
    for (const report of step.reports) apply(report);
    if (step.reports.length > 0) notify();
    return step;
  };

  const rowIndex = (value: string | undefined): number =>
    value === undefined ? -1 : visible().findIndex((entry) => entry.value === value);
  const indexed = (entries: readonly ComboboxEntry[]): { option: ListboxOption; index: number }[] =>
    entries.map((option, index) => ({ option, index }));

  const compound: ComboboxCompound = {
    values,
    value: () => values()[0],
    isOpen,
    query,
    activeValue: () => active,
    activeId: () => (isOpen() && active !== undefined ? rows.get(active)?.id : undefined),
    multiple: () => read().multiple === true,
    disabled: () => read().disabled === true,
    readOnly: () => read().readOnly === true,
    maxSelected: () => read().maxSelected,
    labelFor,
    labels: () => values().map(labelFor),
    matches,
    visible,
    matchingCount: () => visible().length,
    itemState(value, disabled = false) {
      const selected = values().includes(value);
      const maxReached = comboboxLimitReached(values(), value, policy());
      return { selected, highlighted: active === value, disabled: disabled || maxReached, maxReached };
    },
    selectAllState() {
      // Select-all only ever chooses the enabled rows, so only those count.
      const enabled = visible().filter((entry) => entry.disabled !== true);
      const chosen = enabled.filter((entry) => values().includes(entry.value));
      return comboboxSelectAllState(chosen.length, enabled.length);
    },
    inputId: `${options.id}-input`,
    listId: `${options.id}-list`,
    dispatch,
    key: (name) => dispatch({ type: "key", key: name, visible: visible().map((entry) => entry.value) }).handled,
    selectAll() {
      const enabled = ordered()
        .map((row) => row.entry)
        .filter((entry) => entry.disabled !== true)
        .map((entry) => entry.value);
      dispatch({ type: "selectAll", enabled });
    },
    register(entry, element) {
      const row: Row = { entry, id: `${options.id}-option-${rowSeed++}`, element };
      rows.set(entry.value, row);
      knownLabels.set(entry.value, entry.label);
      queueNotify();
      return {
        id: row.id,
        update(next) {
          row.entry = next;
          knownLabels.set(next.value, next.label);
          queueNotify();
        },
        dispose() {
          if (rows.get(row.entry.value) === row) rows.delete(row.entry.value);
          queueNotify();
        },
      };
    },
    api(focus) {
      const move = (step: number | "first" | "last"): void => {
        const list = visible().map((entry) => entry.value);
        if (step === "first" || step === "last") {
          const index = step === "first" ? 0 : list.length - 1;
          dispatch({ type: "highlight", value: list[index], index });
          return;
        }
        dispatch({ type: "key", key: step < 0 ? "ArrowUp" : "ArrowDown", visible: list });
      };
      return {
        value: () => values()[0],
        getValue: () => (read().multiple === true ? [...values()] : values()[0]),
        setValue: (value) => void dispatch({ type: "set", value }),
        inputValue: query,
        displayedText: query,
        setQuery: (text) => void dispatch({ type: "query", text }),
        typeText: (text) => void dispatch({ type: "type", text }),
        isOpen,
        open: () => void dispatch({ type: "open", open: true, reason: "imperative" }),
        close: () => void dispatch({ type: "open", open: false, reason: "imperative" }),
        dismiss: () => void dispatch({ type: "open", open: false, reason: "imperative" }),
        toggle: () => void dispatch({ type: "open", open: !isOpen(), reason: "imperative" }),
        clear: () => void dispatch({ type: "clear" }),
        choose: (value) => void dispatch({ type: "toggle", value }),
        chooseActive: () => {
          if (active !== undefined) dispatch({ type: "toggle", value: active });
        },
        createValue: () => {},
        createText: () => "",
        moveActive: move,
        activeValue: () => active,
        visible: () => indexed(visible()),
        nav: () => indexed(visible()),
        sections: () => [{ group: undefined, options: indexed(visible()) }],
        activeEntry: () => {
          const index = rowIndex(active);
          const option = visible()[index];
          return option === undefined ? undefined : { option, index };
        },
        instanceId: () => options.id,
        listboxId: () => `${options.id}-list`,
        optionId: (index) => {
          const value = visible()[index]?.value;
          return value === undefined ? "" : (rows.get(value)?.id ?? "");
        },
        focus,
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  // Rows mount in a burst; one notification after the burst is enough.
  let queued = false;
  function queueNotify(): void {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      notify();
    });
  }

  return compound;
}
