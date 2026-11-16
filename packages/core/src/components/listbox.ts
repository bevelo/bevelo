// A listbox: a list of options with a single tab stop and an active row.
//
// Focus stays on the listbox; the active row is announced through
// aria-activedescendant instead of by moving DOM focus into the list. That is
// the APG listbox pattern for a widget whose rows are not interactive controls
// of their own, and it is also what makes the list reusable inside a select and
// a combobox: those two keep focus on their trigger/input and only need the
// option ids this module hands out.
//
// Selection is the host's when `value` is present; the internal signal exists
// only for uncontrolled use. The component owns one thing the host does not
// care about: which row is active for the keyboard.
//
// Four decisions worth naming:
//
// - The keyboard model, the type-ahead buffer and the group bucketing are
//   foundation/lists' (keyboard.ts, typeahead.ts, grouping.ts), not this file's:
//   the highlighted row is an id — the option's value — and the foundation
//   decides where a key takes it. What stays here is the option model those
//   modules do not know about: the DOM id derived from a host-array position,
//   the aria-activedescendant resolution, and the report policy.
// - Typeahead has no clock: foundation/lists keeps the buffer as a value it
//   hands back, so "typing restarts on a failed prefix" needs no timer either.
// - Group headings wrap only consecutive options that share a `group`; that
//   consecutive-run rule is grouping.ts' `sectionItems`, so a group named again
//   later is a second role=group with the same label.
// - Disabled options are rendered and announced, but skipped by navigation,
//   typeahead and selection, and carry no click handler at all.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import {
  enabledIds,
  firstEnabledId,
  lastEnabledId,
  listIntent,
  moveTarget,
  rowIndex,
  sectionItems,
  selectAllIn,
  selectRow,
  selectionHas,
  selectionOf,
  toggleRow,
  typeaheadStep,
} from "../foundation/lists";
import type { TypeaheadRow } from "../foundation/lists";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { Child } from "../render";

/** One row of a listbox. */
export interface ListboxOption {
  /** Identity and the value reported through onChange. */
  readonly value: string;
  /** Visible text and the string typeahead matches. */
  readonly label: string;
  /** A disabled row is announced but cannot be reached or chosen. */
  readonly disabled?: boolean;
  /** Heading this row is grouped under; consecutive equal groups share a div. */
  readonly group?: string;
  /** An icon shown before the label and hidden from assistive technology, so
   * it never joins the row's name, its typeahead or its label. The host opts in
   * per row; a row without one leaves the text untouched. */
  readonly icon?: Child;
}

/** An option together with its position in the host's array. The index is what
 * keeps an option's DOM id stable while a combobox filters the visible rows. */
export interface IndexedOption {
  readonly option: ListboxOption;
  readonly index: number;
}

/** A run of consecutive options sharing a group label; undefined is ungrouped. */
export interface OptionSection {
  readonly group: string | undefined;
  readonly options: readonly IndexedOption[];
}

/** The id of the option at a position in the host's array. */
export function optionDomId(instanceId: string, index: number): string {
  return `${instanceId}-option-${index}`;
}

/** A value prop, normalized to the list it means: one selection is one item.
 * `null` is the controlled empty choice a select reports, and means no items. */
export function asValues(
  value: string | readonly string[] | null | undefined,
): readonly string[] {
  if (value === undefined || value === null) {
    return [];
  }
  return typeof value === "string" ? [value] : value;
}

/** Whether a value is selected in a multi-value list.
 *
 * This is the option model's membership test on a plain array, not a second copy
 * of selection.ts: a `Selection` is built where a press is decided, and building
 * one per row in a render path would allocate for every option on every patch.
 * The predicate is the same `includes`. */
export function isSelected(selected: readonly string[], value: string): boolean {
  return selected.includes(value);
}

/** The indexed view of the host's options. */
export function indexOptions(options: readonly ListboxOption[]): IndexedOption[] {
  return options.map((option, index) => ({ option, index }));
}

/**
 * The rows the foundation navigates. The option's value is the id a highlight
 * moves by, its label is what type-ahead is typed at, and only `disabled` can
 * take it out of reach; a row built here carries nothing the foundation does not
 * ask for. Built per call because the host's array is the only truth about
 * which rows exist: a cache would go stale exactly when a filter changes it.
 */
function navigableRows(entries: readonly IndexedOption[]): TypeaheadRow[] {
  return entries.map((entry) => ({
    id: entry.option.value,
    label: entry.option.label,
    disabled: entry.option.disabled === true,
  }));
}

/** The position of an id in the rendered options, or undefined when it is not
 * one of them. Positions are this module's own model: they are what the DOM id
 * in aria-activedescendant is derived from, and nothing else uses them. */
function positionOf(
  entries: readonly IndexedOption[],
  id: string | null,
): number | undefined {
  if (id === null) {
    return undefined;
  }
  const index = rowIndex(navigableRows(entries), id);
  return index === -1 ? undefined : index;
}

/**
 * Splits indexed options into the runs the markup wraps in role=group.
 *
 * The bucketing is grouping.ts' `sectionItems` — consecutive rows sharing a
 * heading are one section, and a heading named again later starts another. The
 * field is renamed here because `options` is this model's name for its rows.
 */
export function groupOptionSections(entries: readonly IndexedOption[]): OptionSection[] {
  return sectionItems(entries, (entry) => entry.option.group).map((section) => ({
    group: section.group,
    options: section.items,
  }));
}

/** The first enabled position, or undefined when every row is disabled. */
export function firstEnabled(entries: readonly IndexedOption[]): number | undefined {
  return positionOf(entries, firstEnabledId(navigableRows(entries)));
}

/** The last enabled position, or undefined when every row is disabled. */
export function lastEnabled(entries: readonly IndexedOption[]): number | undefined {
  return positionOf(entries, lastEnabledId(navigableRows(entries)));
}

/** The first enabled selected position, used when a widget opens on its value. */
export function firstSelectedEnabled(
  entries: readonly IndexedOption[],
  selected: readonly string[],
): number | undefined {
  const selection = selectionOf(selected);
  const chosen = enabledIds(navigableRows(entries)).find((id) => selectionHas(selection, id));
  return positionOf(entries, chosen ?? null);
}

/** The position currently described by aria-activedescendant, if it still exists
 * in the rows being rendered and is not disabled. */
export function resolveActive(entries: readonly IndexedOption[], value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const index = positionOf(entries, value);
  if (index === undefined) {
    return undefined;
  }
  return entries[index]?.option.disabled === true ? undefined : index;
}

/**
 * The enabled position one step away, clamped at the ends. `step` is a count of
 * enabled rows — an arrow is ±1, PageUp/PageDown is the foundation's page — or
 * "first"/"last" for Home and End. It is written out rather than named as
 * keyboard.ts' `ListStep` so that a stable export does not name an experimental
 * type: the shapes are the same, and the foundation's tag may yet change.
 *
 * `from` is undefined when nothing is active yet: a forward step then lands on
 * the first row and a backward one on the last, which is what a listbox with no
 * selection should do. Both decisions are keyboard.ts' `moveTarget` with
 * wrapping off; a position at the end of the list comes back unchanged rather
 * than missing, because the same module's rule is that an end clamps instead of
 * clearing the highlight.
 */
export function moveEnabled(
  entries: readonly IndexedOption[],
  from: number | undefined,
  step: number | "first" | "last",
): number | undefined {
  const rows = navigableRows(entries);
  const fromId = from === undefined ? null : (entries[from]?.option.value ?? null);
  return positionOf(entries, moveTarget(rows, fromId, step, { wrap: false }));
}

/**
 * The position a typeahead buffer points at, searching forward from the active
 * row and wrapping once.
 *
 * Matching is prefix, on the label only, and folded the way every search here is
 * folded: option values are host identity and may be ids or slugs a user never
 * types, and "caf" has to reach "Café". typeahead.ts' `typeaheadStep` is asked
 * for one keystroke with an empty search behind it, which is this function's
 * whole question; the buffer a widget keeps across keys is that module's
 * `{ buffer, target, claimed }`.
 */
export function typeaheadEnabled(
  entries: readonly IndexedOption[],
  from: number | undefined,
  buffer: string,
): number | undefined {
  const fromId = from === undefined ? null : (entries[from]?.option.value ?? null);
  const step = typeaheadStep(navigableRows(entries), fromId, "", buffer);
  return step.claimed ? positionOf(entries, step.target) : undefined;
}

/** Every enabled value in the rows, in order, deduplicated. */
export function enabledValues(entries: readonly IndexedOption[]): string[] {
  return enabledIds(navigableRows(entries));
}

/** A callback signature shared by listbox, select and combobox. Undefined is a
 * single-select clearing its value; an array is a multi-select's next set. */
export type ValueChange = (value: string | string[] | undefined) => void;

const listboxProps = {
  /** The host's selection. A present value makes selection controlled. */
  value: prop.data<string | readonly string[]>(),
  /** What is selected when the host does not control it. */
  defaultValue: prop.data<string | readonly string[]>(),
  /** Whether more than one row can be selected. */
  multiple: prop.boolean(false),
  /** Disables the whole list: no tab stop, no keys, no selection. */
  disabled: prop.boolean(false),
  /** Accessible name of the listbox. */
  label: prop.text(""),
  /** The rows. */
  options: prop.list<ListboxOption>([]),
  /** Renders the selected-state indicator (a check) in each selected row. The
   * reference's indicator is a part its host renders inside an item, so it is
   * an opt-in here too: a listbox that asks for it shows which rows are chosen
   * without relying on colour alone. */
  indicator: prop.boolean(false),
  /** Reports a new selection. */
  onChange: prop.fn<ValueChange>().aliasedAs("onValueChange"),
  /** Id prefix for the option ids. Pass it for a stable id in server-rendered
   * output; generated when absent. */
  id: prop.text(""),
};

export const listbox = defineComponent({
  name: "listbox",
  props: listboxProps,
  setup({ props, signal }) {
    // Lazy, so a host id costs no counter value.
    const autoId = lazyInstanceId("listbox");
    const instanceId = (): string => instanceIdFor(props.peek().id, autoId);
    const internal = signal<string | readonly string[] | undefined>(props.peek().defaultValue);
    const active = signal<string | undefined>(undefined);
    let root: HTMLElement | undefined;
    let typed = "";
    let disposed = false;

    const currentValues = (): readonly string[] =>
      asValues(props.peek().value ?? internal.peek());

    const entriesNow = (): IndexedOption[] => indexOptions(props.peek().options);

    /**
     * The highlighted id, or null when the rendered rows cannot reach it.
     *
     * The signal holds the id — the option's value — because that is what the
     * foundation navigates by and what aria-activedescendant is resolved from;
     * a row that a re-render removed, or that is disabled, has no highlight to
     * speak of, and the next key starts from an edge.
     */
    const highlightOf = (rows: readonly TypeaheadRow[]): string | null => {
      const current = active.peek();
      if (current === undefined) {
        return null;
      }
      const index = rowIndex(rows, current);
      if (index === -1 || rows[index]?.disabled === true) {
        return null;
      }
      return current;
    };

    /** Moves the highlight to an id the foundation answered with. A null answer
     * means there is nowhere to go, so the highlight stays where it is. */
    const setHighlight = (id: string | null): void => {
      if (id !== null) {
        active.set(id);
      }
    };

    /**
     * Writes a selection and reports it. A controlled host keeps the value it
     * gave us, which is why the internal signal is only written when the prop
     * is absent.
     */
    const writeSelection = (next: readonly string[], reported: string | string[]): void => {
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      if (p.value === undefined) {
        internal.set(next);
      }
      p.onChange?.(reported);
    };

    /** Selects a row, or toggles it in multiple mode. */
    const choose = (value: string): void => {
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      const option = p.options.find((candidate) => candidate.value === value);
      if (option === undefined || option.disabled === true) {
        return;
      }
      const selected = currentValues();
      const selection = selectionOf(selected);
      if (p.multiple) {
        // selection.ts decides what a toggle does and where the range anchor
        // ends up; the order ids are reported in is the order they were chosen.
        const next = toggleRow(selection, value);
        writeSelection(next.ids, [...next.ids]);
        return;
      }
      if (selected.length === 1 && selected[0] === value) {
        // Report policy, not selection maths: re-choosing the chosen row of a
        // single-select list is not a change, so the host hears nothing.
        return;
      }
      writeSelection(selectRow(selection, value).ids, value);
    };

    /** Ctrl/Cmd+A: every enabled value, or none once they are all chosen. */
    const chooseAll = (): void => {
      const p = props.peek();
      if (disposed || p.disabled || !p.multiple) {
        return;
      }
      const selected = currentValues();
      // selection.ts answers what "all" means over the rows that exist: the
      // enabled ones, toggled off once every one of them is chosen, with a
      // chosen value outside that set left alone.
      const next = selectAllIn(selectionOf(selected), enabledValues(entriesNow()));
      const unchanged =
        next.ids.length === selected.length &&
        next.ids.every((id, index) => id === selected[index]);
      if (unchanged) {
        return;
      }
      writeSelection(next.ids, [...next.ids]);
    };

    const onOptionClick = (option: ListboxOption): void => {
      const p = props.peek();
      if (disposed || p.disabled || option.disabled === true) {
        return;
      }
      active.set(option.value);
      root?.focus();
      choose(option.value);
    };

    const onFocus = (): void => {
      if (props.peek().disabled || active.peek() !== undefined) {
        return;
      }
      const entries = entriesNow();
      // Opening on the value is this component's policy; which enabled row is
      // first and which chosen row is first are the option model's answers.
      const index = firstSelectedEnabled(entries, currentValues()) ?? firstEnabled(entries);
      setHighlight(index === undefined ? null : (entries[index]?.option.value ?? null));
      typed = "";
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const p = props.peek();
      const key = event.key;

      if ((event.ctrlKey || event.metaKey) && (key === "a" || key === "A")) {
        if (!p.multiple) {
          return;
        }
        event.preventDefault();
        typed = "";
        chooseAll();
        return;
      }

      // Which keys this list has an opinion about is keyboard.ts' `listIntent`:
      // the arrows, PageUp/PageDown with the foundation's page size, Home/End,
      // Enter/Space as activation, and one printable character as type-ahead.
      // A key it does not name — Tab, Escape, a shortcut — stays unclaimed here.
      const intent = listIntent(event);
      if (intent === undefined) {
        typed = "";
        return;
      }
      const rows = navigableRows(entriesNow());
      const from = highlightOf(rows);

      if (intent.kind === "type") {
        // The buffer is typeahead.ts' value, handed back extended, restarted or
        // emptied. Only the keystroke that moved the highlight is consumed: a
        // listbox is also the panel of a select and a combobox, and swallowing
        // a letter that matched nothing would eat the host's own typing.
        const step = typeaheadStep(rows, from, typed, intent.text);
        typed = step.buffer;
        if (!step.claimed) {
          return;
        }
        event.preventDefault();
        setHighlight(step.target);
        return;
      }

      event.preventDefault();
      typed = "";
      if (intent.kind === "activate") {
        if (from !== null) {
          choose(from);
        }
        return;
      }
      // wrap: false — a listbox stops at the ends, and the foundation's rule for
      // an end is to clamp rather than to clear the highlight.
      setHighlight(moveTarget(rows, from, intent.step, { wrap: false }));
    };

    const rootRef = (element: Element | null): void => {
      if (element instanceof HTMLElement) {
        root = element;
      } else {
        root = undefined;
      }
    };

    return {
      api: {
        /** The selection as the listbox renders it. */
        values(): string[] {
          return [...currentValues()];
        },
        /** The single selected value, or the first of a multi-select. */
        value(): string | undefined {
          return currentValues()[0];
        },
        /** The row aria-activedescendant currently names. */
        activeValue(): string | undefined {
          return active.peek();
        },
        /** Selects a value through the same path a press takes. */
        select(value: string): void {
          choose(value);
        },
        /** Moves focus to the listbox root, if it is connected and enabled. */
        focus(): void {
          if (!disposed && !props.peek().disabled) {
            root?.focus();
          }
        },
      },
      mount() {
        return () => {
          disposed = true;
          root = undefined;
        };
      },
      view() {
        const p = props();
        const entries = indexOptions(p.options);
        const selected = asValues(p.value ?? internal());
        const activeEntryIndex = resolveActive(entries, active());
        const activeOption =
          activeEntryIndex === undefined ? undefined : entries[activeEntryIndex];
        const disabled = p.disabled;

        const optionDescription = (entry: IndexedOption): Child => {
          const option = entry.option;
          const optionDisabled = disabled || option.disabled === true;
          const optionSelected = isSelected(selected, option.value);
          const isActive = activeEntryIndex === entry.index;
          // A disabled row has no listener at all: "not clickable" is a fact
          // about the markup rather than a guard inside a handler that runs.
          const click = optionDisabled
            ? {}
            : { click: () => onOptionClick(option) };
          // The indicator is a check for the row's selected state, rendered only
          // while it is selected, as the reference's indicator is.
          const indicator =
            p.indicator && optionSelected
              ? {
                  tag: "span",
                  attrs: {
                    "data-part": "indicator",
                    "data-slot": "listbox-item-indicator",
                    "data-selected": "",
                    "aria-hidden": "true",
                  },
                  children: ["\u2713"],
                }
              : null;
          return {
            tag: "div",
            key: option.value,
            attrs: {
              role: "option",
              id: optionDomId(instanceId(), entry.index),
              "aria-selected": optionSelected ? "true" : "false",
              "aria-disabled": optionDisabled ? "true" : undefined,
              "data-value": option.value,
              "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
              "data-selected": optionSelected ? "" : undefined,
              "data-disabled": optionDisabled ? "" : undefined,
              "data-active": isActive ? "" : undefined,
              // The reference vocabulary for the same fact: the row the
              // keyboard is on. Both names stay because the ported stylesheet
              // and the kit's own rules each read one of them.
              "data-highlighted": isActive ? "" : undefined,
              "data-slot": "listbox-item",
              "data-has-icon": option.icon === undefined ? undefined : "",
            },
            ...(Object.keys(click).length === 0 ? {} : { on: click }),
            children: [
              option.icon === undefined
                ? null
                : {
                    tag: "span",
                    attrs: {
                      "data-part": "icon",
                      "data-slot": "listbox-item-icon",
                      "aria-hidden": "true",
                    },
                    children: [option.icon],
                  },
              option.label,
              indicator,
            ],
          };
        };

        const children: Child[] = [];
        groupOptionSections(entries).forEach((section, sectionIndex) => {
          if (section.group === undefined) {
            for (const entry of section.options) {
              children.push(optionDescription(entry));
            }
            return;
          }
          children.push({
            tag: "div",
            key: `section:${sectionIndex}`,
            attrs: { role: "group", "data-slot": "listbox-group", "aria-label": section.group },
            children: section.options.map(optionDescription),
          });
        });

        return {
          tag: "div",
          ref: rootRef,
          attrs: {
            role: "listbox",
            "data-slot": "listbox",
            "aria-multiselectable": p.multiple ? "true" : "false",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-disabled": disabled ? "true" : undefined,
            "aria-activedescendant":
              activeOption === undefined
                ? undefined
                : optionDomId(instanceId(), activeOption.index),
            tabindex: disabled ? -1 : 0,
            "data-multiple": p.multiple ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            "data-value": selected.length === 0 ? undefined : selected.join(" "),
            "data-has-icons": p.options.some((option) => option.icon !== undefined)
              ? ""
              : undefined,
          },
          on: { keydown: onKeyDown, focus: onFocus },
          children,
        };
      },
    };
  },
});
