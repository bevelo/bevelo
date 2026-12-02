// A listbox on the headless kernel: one tab stop, one active row, no DOM.
//
// This is the shared option model select and combobox are built on. The helpers
// that decide where a key takes the highlight, which rows a query leaves, how
// consecutive groups are bucketed and what a press selects are the view-based
// component's own (`../components/listbox`, foundation/lists behind it), and
// they are re-exported here unchanged: a primitive file must not fork the
// option contract while the view-based component still ships.
//
// What the primitive owns:
//
// - **Selection.** `value` is controlled when the host supplies it; the kernel's
//   controlled latch keeps the local write out, and the gesture is still
//   reported through `onChange` (the older `onValueChange` is folded by the
//   kernel, one call per gesture). `defaultValue` seeds the uncontrolled copy.
// - **The active row.** It is the option's *value*, not its position, because
//   that is what the foundation navigates by and what aria-activedescendant is
//   resolved from. A row a re-render removed, or one that is disabled, has no
//   highlight, and the next key starts from an edge.
// - **The keyboard model.** Arrows, PageUp/PageDown, Home/End and Ctrl+A come
//   from foundation/lists' `listIntent`/`moveTarget`, type-ahead from
//   `typeaheadStep` (so "typing restarts on a failed prefix" needs no clock).
//   Only the keystroke that moved the highlight is claimed, because a listbox is
//   also the panel of a select and a combobox.
// - **The attributes and listeners.** root, one `option` per host-array position,
//   `icon`/`indicator` inside a row, and the `group` wrapper for a run of
//   consecutive rows that share a heading.
//
// What it does not own, because the kernel has no element (plan W1-11): moving
// DOM focus. `api.select` is the imperative half; the adapter focuses the root
// after a press because only it holds the node.
//
// Option ids are derived from the position in the host's array, not from the
// visible order, so a combobox that filters keeps an option's id stable. The
// seed comes from the adapter (`idSeed`) so a server render and hydration agree.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { bindListboxRoot } from "../bindings/list-popup-behavior";
import type { AttrValue } from "../description";
import { createInstanceId } from "../id";
import {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  isSelected,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection, ValueChange } from "./listbox-logic";
import {
  listIntent,
  moveTarget,
  rowIndex,
  selectAllIn,
  selectRow,
  selectionOf,
  toggleRow,
  typeaheadStep,
} from "../foundation/lists";
import type { TypeaheadRow } from "../foundation/lists";

// ---------------------------------------------------------------------------
// The frozen option model (re-exported unchanged)
// ---------------------------------------------------------------------------
//
// B16's mention menu consumes these helpers; the view-based component still
// exports the same implementations from ./components/listbox. This module owns
// no second copy, so the two can never disagree about an id, a selection or a
// type-ahead step.
export {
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
  typeaheadEnabled,
} from "./listbox-logic";
export type { IndexedOption, ListboxOption, OptionSection, ValueChange } from "./listbox-logic";

export type PrimitiveListboxOptions = {
  /** The host's selection. A present value makes selection controlled. */
  value?: string | readonly string[];
  /** What is selected when the host does not control it. */
  defaultValue?: string | readonly string[];
  /** Whether more than one row can be selected. */
  multiple?: boolean;
  /** Disables the whole list: no tab stop, no keys, no selection. */
  disabled?: boolean;
  /** Accessible name of the listbox. */
  label?: string;
  /** The rows. */
  options?: readonly ListboxOption[];
  /** Publishes the indicator part for a selected row. */
  indicator?: boolean;
  /** Reports a new selection. */
  onChange?: ValueChange;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ValueChange;
  /** Id prefix for the option ids. A host value wins over a generated id. */
  id?: string;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration. Never written to the DOM.
   */
  idSeed?: string;
};

export type PrimitiveListboxState = {
  /** The selection in effect: the host's value, or the uncontrolled copy. */
  value: string | readonly string[] | undefined;
  /** The id of the active row (an option's value), or undefined. */
  active: string | undefined;
  /** The type-ahead buffer, extended/restarted/emptied per keystroke. */
  typed: string;
  /** The id this instance's option ids are built from when the host gave none. */
  autoId: string;
};

export type PrimitiveListboxApi = {
  /** The selection as the listbox renders it. */
  values(): string[];
  /** The single selected value, or the first of a multi-select. */
  value(): string | undefined;
  /** The row aria-activedescendant currently names. */
  activeValue(): string | undefined;
  /** Selects a value through the same path a press takes. */
  select(value: string): void;
  /** Moves the highlight without selecting anything. */
  setActive(value: string | undefined): void;
  /** The host's rows, indexed by position in its array. */
  entries(): IndexedOption[];
  /** The rows split into consecutive runs sharing a group heading. */
  sections(): OptionSection[];
  /** The position of the active row in the rendered options, or undefined. */
  activeIndex(): number | undefined;
  /** The option id at a host-array position. */
  optionId(index: number): string;
  /** The id prefix the option ids use. */
  instanceId(): string;
  /**
   * Writes a selection and reports it. The Ctrl+A path lives on the api because
   * the key handler is a module function and the selection policy must stay one.
   */
  writeSelection(next: readonly string[], reported: string | string[]): void;
  /** Advances the type-ahead buffer the key handler keeps across keystrokes. */
  setTyped(typed: string): void;
  /** The current type-ahead buffer. */
  typed(): string;
};

/** One generated id per instance, seeded by an adapter when it has a seed. */
function generateId(seed: string | undefined): string {
  if (seed !== undefined && seed !== "") {
    return "ui-kit-listbox-" + seed;
  }
  return createInstanceId("listbox");
}

/** The id prefix for an instance: the host's when it gave one. */
function instanceIdOf(state: PrimitiveListboxState, options: PrimitiveListboxOptions): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

/** The rows the foundation navigates. Built per call: the host's array is the
 * only truth about which rows exist, and a cache would go stale on a filter. */
function navigableRows(entries: readonly IndexedOption[]): TypeaheadRow[] {
  return entries.map((entry) => ({
    id: entry.option.value,
    label: entry.option.label,
    disabled: entry.option.disabled === true,
  }));
}

/** The option a slot address names; no address means the first repetition. */
function optionAt(
  options: PrimitiveListboxOptions,
  index: number | undefined,
): ListboxOption | undefined {
  return index === undefined ? options.options?.[0] : options.options?.[index];
}

/**
 * The root's key model. It is a module function over the public api so the api's
 * transition helpers exist once: `select` writes and reports, `setActive` moves
 * the highlight, and the buffer is the state field the kernel keeps across the
 * render that follows a keystroke.
 */
function rootKeyDown(
  event: unknown,
  options: PrimitiveListboxOptions,
  api: PrimitiveListboxApi,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined || options.disabled === true) {
    return;
  }
  const key = stroke.key;

  if ((stroke.ctrlKey || stroke.metaKey) && (key === "a" || key === "A")) {
    if (options.multiple !== true) {
      return;
    }
    preventInputDefault(event);
    // Ctrl+A is "choose every enabled row", or "clear them" once all are
    // chosen: selection.ts' `selectAllIn` over the rows that exist.
    const entries = api.entries();
    const next = selectAllIn(selectionOf(api.values()), enabledValues(entries));
    const selected = api.values();
    const unchanged =
      next.ids.length === selected.length &&
      next.ids.every((id, index) => id === selected[index]);
    if (!unchanged) {
      api.writeSelection(next.ids, [...next.ids]);
    }
    return;
  }

  const intent = listIntent(stroke);
  if (intent === undefined) {
    api.setTyped("");
    return;
  }
  const entries = api.entries();
  const rows = navigableRows(entries);
  const from = highlightId(api.activeValue(), rows);

  if (intent.kind === "type") {
    const step = typeaheadStep(rows, from, api.typed(), intent.text);
    api.setTyped(step.buffer);
    if (!step.claimed) {
      return;
    }
    preventInputDefault(event);
    api.setActive(step.target ?? undefined);
    return;
  }

  preventInputDefault(event);
  api.setTyped("");
  if (intent.kind === "activate") {
    if (from !== null) {
      api.select(from);
    }
    return;
  }
  api.setActive(moveTarget(rows, from, intent.step, { wrap: false }) ?? undefined);
}

/** The highlighted id, or null when the rendered rows cannot reach it. */
function highlightId(
  current: string | undefined,
  rows: readonly TypeaheadRow[],
): string | null {
  if (current === undefined) {
    return null;
  }
  const index = rowIndex(rows, current);
  if (index === -1 || rows[index]?.disabled === true) {
    return null;
  }
  return current;
}

/** The root's focus model: opening on the value, else the first enabled row. */
function rootFocus(
  options: PrimitiveListboxOptions,
  api: PrimitiveListboxApi,
): void {
  if (options.disabled === true || api.activeValue() !== undefined) {
    return;
  }
  const entries = api.entries();
  const index = firstSelectedEnabled(entries, api.values()) ?? firstEnabled(entries);
  api.setActive(index === undefined ? undefined : entries[index]?.option.value);
  api.setTyped("");
}

export const listboxPrimitive = definePrimitive<
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  PrimitiveListboxApi
>({
  name: "listbox",
  defaults: {
    multiple: false,
    disabled: false,
    label: "",
    options: [],
    indicator: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    multiple: "boolean",
    disabled: "boolean",
    label: "string",
    options: "value",
    indicator: "boolean",
    onChange: "callback",
    onValueChange: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: options.value !== undefined ? options.value : options.defaultValue,
    active: undefined,
    typed: "",
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId(options.idSeed),
  }),
  api: ({ get, set, options, emit }) => {
    const entriesNow = (): IndexedOption[] => indexOptions(options().options ?? []);
    const currentValues = (): readonly string[] => asValues(get().value);
    const instanceId = (): string => instanceIdOf(get(), options());

    const write = (_next: readonly string[], reported: string | string[]): void => {
      if (options().disabled === true) {
        return;
      }
      // The kernel refuses the local write on a controlled field; the callback
      // still fires, so the host hears the gesture and decides.
      set({ value: reported });
      emit("onChange", reported);
    };

    const choose = (value: string): void => {
      const p = options();
      if (p.disabled === true) {
        return;
      }
      const option = (p.options ?? []).find((candidate) => candidate.value === value);
      if (option === undefined || option.disabled === true) {
        return;
      }
      const selected = currentValues();
      if (p.multiple === true) {
        // selection.ts decides what a toggle does; the order ids are reported
        // in is the order they were chosen.
        const next = toggleRow(selectionOf(selected), value);
        write(next.ids, [...next.ids]);
        return;
      }
      if (selected.length === 1 && selected[0] === value) {
        // Report policy, not selection maths: re-choosing the chosen row of a
        // single-select list is not a change.
        return;
      }
      write(selectRow(selectionOf(selected), value).ids, value);
    };

    return {
      values() {
        return [...currentValues()];
      },
      value() {
        return currentValues()[0];
      },
      activeValue() {
        return get().active;
      },
      select(value) {
        choose(value);
      },
      setActive(value) {
        if (get().active !== value) {
          set({ active: value });
        }
      },
      entries() {
        return entriesNow();
      },
      sections() {
        return groupOptionSections(entriesNow());
      },
      activeIndex() {
        return resolveActive(entriesNow(), get().active);
      },
      optionId(index) {
        return optionDomId(instanceId(), index);
      },
      instanceId,
      writeSelection(next, reported) {
        write(next, reported);
      },
      setTyped(typed) {
        if (get().typed !== typed) {
          set({ typed });
        }
      },
      typed() {
        return get().typed;
      },
    };
  },
  slots: (state, options) => {
    const values = asValues(state.value);
    const instanceId = (): string => instanceIdOf(state, options);
    const disabledRow = (option: ListboxOption | undefined): boolean =>
      options.disabled === true || option?.disabled === true;
    const groupAt = (index: number | undefined): OptionSection | undefined =>
      groupOptionSections(indexOptions(options.options ?? []))[index ?? 0];

    const slots: Record<
      string,
      SlotDefinition<PrimitiveListboxOptions, PrimitiveListboxState, PrimitiveListboxApi>
    > = {
      root: {
        tag: "div",
        role: "listbox",
        state: () => {
          const entries = indexOptions(options.options ?? []);
          return {
            value: state.value,
            values: asValues(state.value),
            activeValue: state.active,
            activeIndex: resolveActive(entries, state.active),
            multiple: options.multiple === true,
            disabled: options.disabled === true,
          };
        },
        attrs: (): Record<string, AttrValue> => {
          return {
            role: "listbox",
            "data-slot": "listbox",
            "aria-multiselectable": options.multiple === true ? "true" : "false",
            "aria-label":
              options.label === "" || options.label === undefined ? undefined : options.label,
            "aria-disabled": options.disabled === true ? "true" : undefined,
            tabindex: options.disabled === true ? -1 : 0,
            "data-multiple": options.multiple === true ? "" : undefined,
            "data-disabled": options.disabled === true ? "" : undefined,
            "data-value": values.length === 0 ? undefined : values.join(" "),
            "data-has-icons":
              (options.options ?? []).some((option) => option.icon !== undefined)
                ? ""
                : undefined,
          };
        },
        live: (current, opts) => {
          const activeIndex = resolveActive(indexOptions(opts.options ?? []), current.active);
          return {
            "aria-activedescendant":
              activeIndex === undefined
                ? undefined
                : optionDomId(instanceIdOf(current, opts), activeIndex),
          };
        },
        on: (_current, currentOptions, ctx) => ({
          keydown: (event) => rootKeyDown(event, currentOptions, ctx.api),
          focus: () => rootFocus(currentOptions, ctx.api),
        }),
        bind: (el, ctx) => bindListboxRoot(el, ctx),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const selected = asValues(current.value);
          return [
            option?.value,
            option?.label,
            option?.disabled === true,
            option?.icon,
            option !== undefined && isSelected(selected, option.value),
            opts.disabled === true,
            instanceIdOf(current, opts),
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
            disabled: disabledRow(option),
            selected: option === undefined ? false : isSelected(values, option.value),
            active: option !== undefined && state.active === option.value,
          };
        },
        attrs: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined) {
            return {};
          }
          const optionDisabled = disabledRow(option);
          const optionSelected = isSelected(values, option.value);
          return {
            role: "option",
            id: optionDomId(instanceId(), address.index ?? 0),
            "aria-selected": optionSelected ? "true" : "false",
            "aria-disabled": optionDisabled ? "true" : undefined,
            "data-value": option.value,
            "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
            "data-selected": optionSelected ? "" : undefined,
            "data-disabled": optionDisabled ? "" : undefined,
            "data-slot": "listbox-item",
            "data-has-icon": option.icon === undefined ? undefined : "",
          };
        },
        live: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const isActive = option !== undefined && current.active === option.value;
          return {
            "data-active": isActive ? "" : undefined,
            "data-highlighted": isActive ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => {
          const option = optionAt(options, address.index);
          // A disabled row has no listener at all: "not clickable" is a fact
          // about the markup rather than a guard inside a handler that runs.
          if (option === undefined || disabledRow(option)) {
            return {};
          }
          return {
            click: () => {
              ctx.api.setActive(option.value);
              ctx.api.select(option.value);
            },
          };
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) =>
          optionAt(options, address.index)?.icon !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "icon",
          "data-slot": "listbox-item-icon",
          "aria-hidden": "true",
        }),
      },
      indicator: {
        tag: "span",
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
          "data-slot": "listbox-item-indicator",
          "data-selected": "",
          "aria-hidden": "true",
        }),
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) => groupAt(address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          group: groupAt(address.index)?.group,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "listbox-group",
          "aria-label": groupAt(address.index)?.group,
        }),
      },
    };
    return slots;
  },
  agent: {
    actions: ["select", "clear"],
    contract: ({ api }) => ({
      state: () => JSON.stringify(api.values()),
      restore: (value) => {
        try {
          const next = JSON.parse(value);
          if (!Array.isArray(next) || !next.every((v) => typeof v === "string")) return false;
          api.writeSelection(next, next.length === 1 ? (next[0] ?? next) : next);
          return true;
        } catch {
          return false;
        }
      },
    }),
  },
});
