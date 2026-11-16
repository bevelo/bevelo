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
// Three decisions worth naming:
//
// - Typeahead has no clock. A per-keystroke buffer grows while the letters
//   match; when the extended buffer stops matching it restarts with the new
//   letter, and any navigation key clears it. A timer would make the result
//   depend on wall time, which is exactly what this kit keeps out of components.
// - A printable key is only claimed when it moved the active row. A listbox is
//   also the panel of a select and a combobox; swallowing every letter that
//   matched nothing would eat the host's own typing.
// - Group headings wrap only consecutive options that share a `group`; a group
//   named again later becomes a second role=group with the same label. Keeping
//   original option order matters more than merging headings, because the order
//   is what a screen reader reads and what a consumer sorts by.
// - Disabled options are rendered and announced, but skipped by navigation,
//   typeahead and selection, and carry no click handler at all.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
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

/** Whether a value is selected in a multi-value list. */
export function isSelected(selected: readonly string[], value: string): boolean {
  return selected.includes(value);
}

/** The indexed view of the host's options. */
export function indexOptions(options: readonly ListboxOption[]): IndexedOption[] {
  return options.map((option, index) => ({ option, index }));
}

/** Splits indexed options into the runs the markup wraps in role=group. */
export function groupOptionSections(entries: readonly IndexedOption[]): OptionSection[] {
  const sections: { group: string | undefined; options: IndexedOption[] }[] = [];
  for (const entry of entries) {
    const group = entry.option.group;
    const last = sections[sections.length - 1];
    if (last !== undefined && last.group === group) {
      last.options.push(entry);
    } else {
      sections.push({ group, options: [entry] });
    }
  }
  return sections;
}

/** The first enabled position, or undefined when every row is disabled. */
export function firstEnabled(entries: readonly IndexedOption[]): number | undefined {
  for (let index = 0; index < entries.length; index += 1) {
    if (entries[index]?.option.disabled !== true) {
      return index;
    }
  }
  return undefined;
}

/** The last enabled position, or undefined when every row is disabled. */
export function lastEnabled(entries: readonly IndexedOption[]): number | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index]?.option.disabled !== true) {
      return index;
    }
  }
  return undefined;
}

/** The first enabled selected position, used when a widget opens on its value. */
export function firstSelectedEnabled(
  entries: readonly IndexedOption[],
  selected: readonly string[],
): number | undefined {
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry !== undefined && entry.option.disabled !== true && selected.includes(entry.option.value)) {
      return index;
    }
  }
  return undefined;
}

/** The position currently described by aria-activedescendant, if it still exists
 * in the rows being rendered and is not disabled. */
export function resolveActive(entries: readonly IndexedOption[], value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry !== undefined && entry.option.value === value) {
      return entry.option.disabled === true ? undefined : index;
    }
  }
  return undefined;
}

/**
 * The enabled position one arrow press away, clamped at the ends.
 *
 * `from` is undefined when nothing is active yet: ArrowDown then lands on the
 * first row and ArrowUp on the last, which is what a listbox with no selection
 * should do.
 */
export function moveEnabled(
  entries: readonly IndexedOption[],
  from: number | undefined,
  step: 1 | -1,
): number | undefined {
  if (entries.length === 0) {
    return undefined;
  }
  let index = (from ?? (step > 0 ? -1 : entries.length)) + step;
  while (index >= 0 && index < entries.length) {
    if (entries[index]?.option.disabled !== true) {
      return index;
    }
    index += step;
  }
  return undefined;
}

/**
 * The position a typeahead buffer points at, searching forward from the active
 * row and wrapping once.
 *
 * Matching is prefix, case-insensitive, on the label only: option values are
 * host identity and may be ids or slugs a user never types.
 */
export function typeaheadEnabled(
  entries: readonly IndexedOption[],
  from: number | undefined,
  buffer: string,
): number | undefined {
  const needle = buffer.toLowerCase();
  if (needle === "" || entries.length === 0) {
    return undefined;
  }
  const start = from ?? -1;
  for (let step = 1; step <= entries.length; step += 1) {
    const index = (start + step + entries.length) % entries.length;
    const entry = entries[index];
    if (entry !== undefined && entry.option.disabled !== true) {
      if (entry.option.label.toLowerCase().startsWith(needle)) {
        return index;
      }
    }
  }
  return undefined;
}

/** Every enabled value in the rows, in order, deduplicated. */
export function enabledValues(entries: readonly IndexedOption[]): string[] {
  const values: string[] = [];
  for (const entry of entries) {
    if (entry.option.disabled !== true && !values.includes(entry.option.value)) {
      values.push(entry.option.value);
    }
  }
  return values;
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

    const currentActive = (entries: readonly IndexedOption[]): number | undefined =>
      resolveActive(entries, active.peek());

    const setActiveIndex = (entries: readonly IndexedOption[], index: number | undefined): void => {
      if (index === undefined) {
        return;
      }
      const entry = entries[index];
      if (entry !== undefined) {
        active.set(entry.option.value);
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
      if (p.multiple) {
        const next = selected.includes(value)
          ? selected.filter((entry) => entry !== value)
          : [...selected, value];
        writeSelection(next, [...next]);
        return;
      }
      if (selected.length === 1 && selected[0] === value) {
        return;
      }
      writeSelection([value], value);
    };

    /** Ctrl/Cmd+A: every enabled value, replacing the current set. */
    const chooseAll = (): void => {
      const p = props.peek();
      if (disposed || p.disabled || !p.multiple) {
        return;
      }
      const next = enabledValues(entriesNow());
      const selected = currentValues();
      const unchanged =
        next.length === selected.length && next.every((value) => selected.includes(value));
      if (unchanged) {
        return;
      }
      writeSelection(next, [...next]);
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
      const selected = currentValues();
      const index = firstSelectedEnabled(entries, selected) ?? firstEnabled(entries);
      setActiveIndex(entries, index);
      typed = "";
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const entries = entriesNow();
      const current = currentActive(entries);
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

      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        typed = "";
        setActiveIndex(entries, moveEnabled(entries, current, key === "ArrowDown" ? 1 : -1));
        return;
      }
      if (key === "Home") {
        event.preventDefault();
        typed = "";
        setActiveIndex(entries, firstEnabled(entries));
        return;
      }
      if (key === "End") {
        event.preventDefault();
        typed = "";
        setActiveIndex(entries, lastEnabled(entries));
        return;
      }
      if (key === "Enter") {
        event.preventDefault();
        typed = "";
        const entry = current === undefined ? undefined : entries[current];
        if (entry !== undefined) {
          choose(entry.option.value);
        }
        return;
      }
      if (key === " " || key === "Spacebar") {
        event.preventDefault();
        typed = "";
        const entry = current === undefined ? undefined : entries[current];
        if (entry !== undefined) {
          choose(entry.option.value);
        }
        return;
      }
      if (key === "Tab") {
        typed = "";
        return;
      }
      if (
        key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const extended = typed + key;
        const extendedMatch = typeaheadEnabled(entries, current, extended);
        const buffer = extendedMatch === undefined ? key : extended;
        const index = typeaheadEnabled(entries, current, buffer);
        if (index === undefined) {
          // Nothing matched, so this key belongs to whatever contains us: leave
          // the event unclaimed and start the next buffer from scratch.
          typed = "";
          return;
        }
        typed = buffer;
        setActiveIndex(entries, index);
        event.preventDefault();
      }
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
