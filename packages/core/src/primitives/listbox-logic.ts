// The pure logic of the `listbox` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

import {
  enabledIds,
  firstEnabledId,
  lastEnabledId,
  moveTarget,
  rowIndex,
  sectionItems,
  selectionHas,
  selectionOf,
  typeaheadStep,
} from "../foundation/lists";
import type { TypeaheadRow } from "../foundation/lists";
import type { Child } from "../description";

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
