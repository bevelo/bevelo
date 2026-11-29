// The pure logic of the `autocomplete` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { filterItems, matchesQuery } from "../foundation/lists";

// An autocomplete: a text field with a suggestion list, for a value the host
// already has as plain strings.
//
// It is a combobox, so it follows the same rules command's palette does: focus
// stays in the input and the highlighted suggestion is published through
// aria-activedescendant. What differs is what the field means. A command palette
// searches commands; an autocomplete *is* a value field whose text doubles as
// the search query. Three decisions follow from that:
//
// 1. Text and value are separate facts. Typing changes the text (and is reported
//    through onInput); choosing a suggestion changes the value (reported
//    through onChange) and, when the text is not controlled, fills the field
//    with it. Conflating them is what makes autocompletes fight their host.
// 2. After a choice the text equals the value, so the filter switches to "show
//    everything" rather than filtering the list by the value that was just
//    picked. Without that rule reopening the popup would always show one row.
// 3. `value` and `query` are controlled the way dialog's `open` is: a present
//    prop is the truth, an absent one leaves the state to the machine. A
//    controlled query therefore means the host, not the component, decides what
//    the field shows after a choice.
//
// Home/End follow the same split: they are the caret's keys until the popup is
// open, and only then do they move the highlight (the combobox rule, bug #6).
//
// Closing on blur is handled with focusout and the popup swallows pointerdown so
// a click on a suggestion cannot blur the input before the click lands. The
// popup is a sibling of the input, not portalled: a suggestion list is part of
// the field's box, and clipping it is the stylesheet's job.
//
// The filter and the keyboard model are foundation/lists': filter.ts decides
// which suggestions a query leaves and how "café" folds, keyboard.ts decides
// which key moves the highlight, how far, and when Home/End stop being the
// caret's. This file decides what the field means — text vs value, and that the
// text's own value is not a query.
//
// @stable — follows semver.


/** Decides whether an option matches the typed text. */
export type AutocompleteFilter = (option: string, query: string) => boolean;

/** The default match: filter.ts' folded substring test, so "cafe" reaches
 * "Café"; an empty query matches everything. */
export const defaultAutocompleteFilter: AutocompleteFilter = (option, query) =>
  matchesQuery(option, query.trim());

/** The filtering contract, exported so a host can show its own count. */
export function filterOptions(
  options: readonly string[],
  query: string,
  filter: AutocompleteFilter = defaultAutocompleteFilter,
): string[] {
  const needle = query.trim();
  if (needle === "") {
    return [...options];
  }
  // The default is filter.ts' match; a host's predicate is asked the query as it
  // was typed, which is the contract this function has always had.
  return filter === defaultAutocompleteFilter
    ? filterItems(options, needle, (option) => option)
    : options.filter((option) => filter(option, query));
}

/** Why the popup opened or closed, reported in no callback today; kept named so
 * a host's own analytics can mirror the component's vocabulary. */
export type AutocompleteReason =
  | "focus"
  | "input"
  | "keyboard"
  | "select"
  | "escape-key"
  | "blur"
  | "trigger-press"
  | "clear-press"
  | "imperative";

/** The imperative surface an adapter exposes. */
export interface AutocompleteApi {
  /** The committed value, controlled or internal. */
  value(): string;
  /** The text currently in the field. */
  text(): string;
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** Commits a value exactly as choosing it from the list would. */
  setValue(value: string): void;
}

type AutocompleteStates = "closed" | "open";

interface AutocompleteContext {
  readonly value: string;
  readonly text: string;
}

interface AutocompleteEvents {
  open: { reason: AutocompleteReason };
  close: { reason: AutocompleteReason };
  type: { text: string };
  clear: { reason: AutocompleteReason };
  select: { option: string };
  /** A controlled value arriving as a value; never reported back. */
  syncValue: { value: string };
}

