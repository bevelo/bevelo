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
// Internal module: not a public subpath.

import {
  sectionItems,
  selectionHas,
  selectionOf,
  typeaheadStep,
} from "../foundation/lists";
import type { TypeaheadRow } from "../foundation/lists";
import type { Child } from "../description";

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
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i]!.option.value === id) {
      return i;
    }
  }
  return undefined;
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
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true) {
      for (let j = 0; j < i; j += 1) {
        if (entries[j]!.option.value === opt.value) {
          return j;
        }
      }
      return i;
    }
  }
  return undefined;
}

function lastEnabledFallback(entries: readonly IndexedOption[]): number | undefined {
  const seen = new Set<string>();
  let lastId: string | null = null;
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true && !seen.has(opt.value)) {
      seen.add(opt.value);
      lastId = opt.value;
    }
  }
  return positionOf(entries, lastId);
}

/** The last enabled position, or undefined when every row is disabled. */
export function lastEnabled(entries: readonly IndexedOption[]): number | undefined {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true) {
      const id = opt.value;
      let firstDisabledPos: number | undefined;
      for (let j = 0; j < i; j += 1) {
        const earlier = entries[j]!.option;
        if (earlier.value === id) {
          if (earlier.disabled !== true) {
            return lastEnabledFallback(entries);
          }
          if (firstDisabledPos === undefined) {
            firstDisabledPos = j;
          }
        }
      }
      return firstDisabledPos ?? i;
    }
  }
  return undefined;
}

/** The first enabled selected position, used when a widget opens on its value. */
export function firstSelectedEnabled(
  entries: readonly IndexedOption[],
  selected: readonly string[],
): number | undefined {
  if (selected.length === 0 || entries.length === 0) {
    return undefined;
  }
  const selection = selectionOf(selected);
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true && selectionHas(selection, opt.value)) {
      for (let j = 0; j < i; j += 1) {
        if (entries[j]!.option.value === opt.value) {
          return j;
        }
      }
      return i;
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
  if (entries.length === 0) {
    return undefined;
  }
  if (step === "first") {
    return firstEnabled(entries);
  }
  if (step === "last") {
    return lastEnabled(entries);
  }
  const fromId = from === undefined ? null : (entries[from]?.option.value ?? null);
  const seen = new Set<string>();
  const enabledIdx: number[] = [];
  let at = -1;
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true && !seen.has(opt.value)) {
      seen.add(opt.value);
      if (fromId !== null && opt.value === fromId) {
        at = enabledIdx.length;
      }
      enabledIdx.push(i);
    }
  }
  if (enabledIdx.length === 0) {
    return undefined;
  }
  let targetPos: number;
  if (!Number.isFinite(step)) {
    targetPos = at >= 0 ? enabledIdx[at]! : enabledIdx[0]!;
  } else {
    const count = Math.trunc(Math.abs(step));
    if (at < 0) {
      targetPos = step >= 0 ? enabledIdx[0]! : enabledIdx[enabledIdx.length - 1]!;
    } else if (count === 0) {
      targetPos = enabledIdx[at]!;
    } else {
      const offset = step >= 0 ? count : -count;
      const clamped = Math.min(enabledIdx.length - 1, Math.max(0, at + offset));
      targetPos = enabledIdx[clamped]!;
    }
  }
  const targetId = entries[targetPos]!.option.value;
  for (let j = 0; j < targetPos; j += 1) {
    if (entries[j]!.option.value === targetId) {
      return j;
    }
  }
  return targetPos;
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
  const rows: TypeaheadRow[] = new Array(entries.length);
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    rows[i] = { id: opt.value, label: opt.label, disabled: opt.disabled === true };
  }
  const step = typeaheadStep(rows, fromId, "", buffer);
  return step.claimed ? positionOf(entries, step.target) : undefined;
}

/** Every enabled value in the rows, in order, deduplicated. */
export function enabledValues(entries: readonly IndexedOption[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i += 1) {
    const opt = entries[i]!.option;
    if (opt.disabled !== true && !seen.has(opt.value)) {
      seen.add(opt.value);
      ids.push(opt.value);
    }
  }
  return ids;
}

/** A callback signature shared by listbox, select and combobox. Undefined is a
 * single-select clearing its value; an array is a multi-select's next set. */
export type ValueChange = (value: string | string[] | undefined) => void;
