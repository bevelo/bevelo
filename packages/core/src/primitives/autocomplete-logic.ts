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
// open, and only then do they move the highlight (the combobox rule).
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
// Internal module: not a public subpath.

import { filterItems, matchesQuery } from "../foundation/lists";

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
  // was typed.
  return filter === defaultAutocompleteFilter
    ? filterItems(options, needle, (option) => option)
    : options.filter((option) => filter(option, query));
}

/** Why the popup opened or closed. No callback reports it; it is named so a
 * host's own analytics can mirror the component's vocabulary. */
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

/** One piece of a suggestion's text: a run that matches the query, or one that does not. */
export interface MatchSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Splits a suggestion's text around the first case-insensitive occurrence of the
 * query, so a host can emphasize the part the reader typed. An empty query or
 * no occurrence is one unmatched segment.
 */
export function matchSegments(text: string, query: string): readonly MatchSegment[] {
  const needle = query.trim();
  if (needle === "") return [{ text, match: false }];
  const start = text.toLowerCase().indexOf(needle.toLowerCase());
  if (start === -1) return [{ text, match: false }];
  const end = start + needle.length;
  const segments: MatchSegment[] = [];
  if (start > 0) segments.push({ text: text.slice(0, start), match: false });
  segments.push({ text: text.slice(start, end), match: true });
  if (end < text.length) segments.push({ text: text.slice(end), match: false });
  return segments;
}

/** One entry of an autocomplete's `items`: a suggestion, a separator, or a labelled group of suggestions. */
export type AutocompleteItem =
  | string
  | { readonly type: "separator" }
  | { readonly type: "group"; readonly label: string; readonly items: readonly string[] };

/** The suggestions `items` holds, flattened in order: what the primitive's `options` receives. */
export function autocompleteItemValues(items: readonly AutocompleteItem[]): string[] {
  const values: string[] = [];
  for (const item of items) {
    if (typeof item === "string") values.push(item);
    else if (item.type === "group") values.push(...item.items);
  }
  return values;
}

/** One rendered row: the suggestion and its index among the visible ones (the option part's address). */
export interface AutocompleteRow {
  readonly option: string;
  readonly index: number;
}

/** What an adapter renders for `items`: rows, separators and groups, holding only visible suggestions. */
export type AutocompleteSection =
  | { readonly kind: "row"; readonly row: AutocompleteRow }
  | { readonly kind: "separator" }
  | { readonly kind: "group"; readonly label: string; readonly rows: readonly AutocompleteRow[] };

/**
 * Lays the visible suggestions out in `items`' structure. A group whose
 * suggestions are all filtered out is dropped, and so is a separator without a
 * rendered section on both sides.
 */
export function autocompleteSections(
  items: readonly AutocompleteItem[],
  visible: readonly string[],
): AutocompleteSection[] {
  const indexOf = new Map<string, number>();
  visible.forEach((option, index) => {
    if (!indexOf.has(option)) indexOf.set(option, index);
  });
  const row = (option: string): AutocompleteRow | undefined => {
    const index = indexOf.get(option);
    return index === undefined ? undefined : { option, index };
  };
  const sections: AutocompleteSection[] = [];
  for (const item of items) {
    if (typeof item === "string") {
      const found = row(item);
      if (found !== undefined) sections.push({ kind: "row", row: found });
    } else if (item.type === "group") {
      const rows = item.items.map(row).filter((found): found is AutocompleteRow => found !== undefined);
      if (rows.length > 0) sections.push({ kind: "group", label: item.label, rows });
    } else if (sections.length > 0 && sections[sections.length - 1]!.kind !== "separator") {
      sections.push({ kind: "separator" });
    }
  }
  if (sections.length > 0 && sections[sections.length - 1]!.kind === "separator") sections.pop();
  return sections;
}

/**
 * The wrap a looping list adds to the field's arrow keys: ArrowDown on the last
 * visible suggestion goes to the first, ArrowUp on the first goes to the last.
 * Undefined when the primitive's own step applies.
 */
export function autocompleteLoopStep(
  key: string,
  visible: readonly string[],
  active: string | undefined,
): "first" | "last" | undefined {
  if (visible.length === 0 || active === undefined) return undefined;
  const index = visible.indexOf(active);
  if (key === "ArrowDown" && index === visible.length - 1) return "first";
  if (key === "ArrowUp" && index === 0) return "last";
  return undefined;
}




