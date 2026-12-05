// A command palette: one search field over a host-owned command list.
//
// The interaction has exactly two states (closed, open), so the open/closed
// graph is a machine and everything else is derived from props and the query:
//
//   props.groups + query  -> filterCommandGroups -> what is on screen
//   activeId signal       -> aria-selected / aria-activedescendant
//
// Three decisions shape the rest:
//
// 1. Focus never leaves the input. A command palette is typed into, and moving
//    DOM focus onto an option would lose the caret; the active option is
//    published through aria-activedescendant instead, which is the APG combobox
//    pattern. Options therefore carry no tabindex at all.
// 2. The panel is portalled and centred with position:fixed + translate, not by
//    the positioning engine. It is anchored to the viewport, not to a trigger,
//    so there is no rect to compute and nothing to flip.
// 3. While open the palette is a layer. An outside press closes it through
//    bindDismissals (like popover), and Tab cycles inside the panel while it is
//    visible, so the palette cannot be left open behind a keyboard that has
//    tabbed away from it. Both are released on close: a closed palette must not
//    swallow presses or hold focus. Escape still closes from inside the panel,
//    where the input's own handler claims it first.
// 4. Query is controlled the same way dialog's open is: a present `query` prop
//    makes it controlled and typing is reported through `onInput`; when
//    the prop is absent the palette owns the text. Without the callback a
//    controlled query would be write-only.
//
// The keyboard model and the match/rank behind the filter are foundation/lists'
// (keyboard.ts, filter.ts): this file decides what a palette does with a step —
// run, close, search — not where a step lands.
//
// Keyboard registration is deliberately absent: an `openShortcut` prop ("mod+k")
// would need a document-level key listener with modifier normalisation, focus
// restoration and collision policy — that is a shortcuts layer's job, not a
// component's. The host binds the shortcut and calls api.open()/api.toggle().
//
// Internal module: not a public subpath.

import { matchesQuery, rankItems } from "../foundation/lists";
import { fuzzyScore } from "../foundation/text-fuzzy";
import type { Child } from "../description";

/** Why the palette opened or closed; reported to the host. */
export type CommandDismissReason = "escape-key" | "outside-press" | "run" | "imperative";

/** One runnable command. */
export interface CommandItem {
  /** Stable identity; `onRun` and `api.run` report this. */
  readonly id: string;
  /** The text shown in the row and matched by the default filter. */
  readonly label: string;
  /** Extra search terms that are not shown. */
  readonly keywords?: readonly string[];
  /** A display-only hint ("mod+k"); the palette does not bind it. */
  readonly shortcut?: string;
  /** An icon rendered before the label; description content, so it is
   * aria-hidden and the row's name stays the label. */
  readonly icon?: readonly Child[];
  /** Disabled rows stay rendered but can never become active or run. */
  readonly disabled?: boolean;
  /** The item's own action, run before `onRun` is reported. */
  readonly run?: () => void;
}

/** One titled section of commands. */
export interface CommandGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly CommandItem[];
}

/** The bit of a shortcuts registry the palette uses; see @bevelo/shortcuts. */
export interface ShortcutRegistrar {
  register(
    keys: string,
    handler: (event: unknown) => void,
    options?: { id?: string; description?: string; scope?: string },
  ): () => void;
}

export type CommandFilter = (item: CommandItem, query: string) => boolean;

/** The text an item is matched by: its label first, then every keyword, scored
 * separately so a "starts with" rank stays meaningful for each piece. */
function itemSearchText(item: CommandItem): readonly string[] {
  return [item.label, ...(item.keywords ?? [])];
}

/** Matches the label and every keyword, folded the way every search here folds;
 * an empty query matches all. */
export const defaultCommandFilter: CommandFilter = (item, query) =>
  itemSearchText(item).some((piece) => matchesQuery(piece, query));

/**
 * Matches the label and every keyword with the kit's fuzzy scorer: the query's
 * letters in order, so "sem" finds "Search Emoji" and "gp" finds "Git push".
 * An empty query matches all.
 */
export const fuzzyCommandFilter: CommandFilter = (item, query) =>
  query.trim() === "" || itemSearchText(item).some((piece) => fuzzyScore(piece, query) > 0);

/** A group with only the items that survived the filter. */
export interface CommandMatch {
  readonly group: CommandGroup;
  readonly items: readonly CommandItem[];
}

/**
 * The filtering contract, exported so a host can render its own count or test
 * the same predicate the palette uses. Empty groups are dropped, because a
 * heading with no rows under it is noise.
 *
 * The default does more than filter: it ranks (filter.ts' `rankItems`), because
 * the row Enter runs should be the row the reader meant rather than the first one
 * that happened to match. Ties keep the host's order, and the groups keep it too
 * — group order is the document order a screen reader reads. A host's predicate
 * answers yes or no, so it filters without ranking.
 */
export function filterCommandGroups(
  groups: readonly CommandGroup[],
  query: string,
  filter?: CommandFilter,
): CommandMatch[] {
  const matches: CommandMatch[] = [];
  for (const group of groups) {
    const items =
      filter === undefined
        ? rankItems(group.items, query, itemSearchText)
        : group.items.filter((item) => filter(item, query));
    if (items.length > 0) {
      matches.push({ group, items });
    }
  }
  return matches;
}

/** The imperative surface an adapter exposes. */
export interface CommandApi {
  /** Whether the palette is open right now. */
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
  /** The query currently in effect. */
  query(): string;
  /** Replaces the query, exactly as typing would. */
  setQuery(value: string): void;
  /** The id of the active option, if one is active. */
  activeId(): string | undefined;
  /** Runs a command by id, even when the filter hides it. False when disabled or unknown. */
  run(id: string): boolean;
}

// The inline command list: a filtered list the host composes from rows
// (`<CommandItem>`), with no dialog and no primitive instance. Every adapter
// keeps the rows, the query, the highlight and the page stack in its own
// reactive state; the decisions below are shared so the keyboard, the filter
// and the highlight agree across frameworks.

/**
 * How an inline command list filters its rows: a predicate, a named mode, or
 * `false` to keep every row (a host that filters on a server). `true`,
 * `"fuzzy"` and an absent value use `defaultCommandFilter`.
 */
export type CommandFilterMode = CommandFilter | boolean | "fuzzy" | "contains" | "startsWith";

/** The predicate a filter mode stands for. */
export function resolveCommandFilter(mode: CommandFilterMode | undefined): CommandFilter {
  if (mode === false) return () => true;
  if (typeof mode === "function") return mode;
  if (mode === "contains" || mode === "startsWith") {
    const test =
      mode === "contains"
        ? (piece: string, query: string) => piece.includes(query)
        : (piece: string, query: string) => piece.startsWith(query);
    return (item, query) => {
      const folded = query.trim().toLowerCase();
      return folded === "" || itemSearchText(item).some((piece) => test(piece.toLowerCase(), folded));
    };
  }
  return defaultCommandFilter;
}

/** A command entry inside `CommandData`. */
export interface CommandDataItem {
  readonly value: string;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly shortcut?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly items?: CommandData | undefined;
  readonly icon?: unknown;
}

/**
 * Structured command data an inline list hands back to the host's list
 * rendering: plain strings, entries, separators and titled groups.
 */
export type CommandData = readonly (
  | string
  | CommandDataItem
  | { readonly type: "separator" }
  | { readonly type: "group"; readonly label?: string | undefined; readonly items: CommandData }
)[];

/** One row a host registered with an inline command list. */
export interface CommandEntry {
  /** What `onRun` and `onHighlight` report. */
  readonly value: string;
  /** The text the filter matches. */
  readonly label: string;
  readonly keywords?: readonly string[] | undefined;
  /** A disabled row stays rendered but is never highlighted or run by the keyboard. */
  readonly disabled?: boolean | undefined;
}

/** Whether a row survives the query; an empty query keeps every row. */
export function commandEntryMatches(entry: CommandEntry, query: string, filter: CommandFilter): boolean {
  if (query === "") return true;
  return filter(
    { id: entry.value, label: entry.label, ...(entry.keywords === undefined ? {} : { keywords: entry.keywords }) },
    query,
  );
}

/** The rows the highlight can land on: enabled and matching, in the host's order. */
export function commandRunnable<Entry extends CommandEntry>(
  entries: readonly Entry[],
  query: string,
  filter: CommandFilter,
): Entry[] {
  return entries.filter((entry) => entry.disabled !== true && commandEntryMatches(entry, query, filter));
}

/** The highlighted row: the requested value while it is runnable, else the first runnable row. */
export function commandHighlighted(
  runnable: readonly CommandEntry[],
  requested: string | undefined,
): string | undefined {
  if (requested !== undefined && runnable.some((entry) => entry.value === requested)) return requested;
  return runnable[0]?.value;
}

/** What a key does in an inline command list. */
export type CommandKeyAction<Entry extends CommandEntry> =
  | { readonly kind: "highlight"; readonly entry: Entry; readonly index: number }
  | { readonly kind: "run"; readonly entry: Entry };

/**
 * The step a key takes from the highlighted row. ArrowDown and ArrowUp wrap,
 * Home and End jump, Enter runs the highlighted row (the first when none is).
 * Any other key, or an empty list, does nothing and the caller lets the event
 * through.
 */
export function commandKeyAction<Entry extends CommandEntry>(
  runnable: readonly Entry[],
  highlighted: string | undefined,
  key: string,
): CommandKeyAction<Entry> | undefined {
  if (runnable.length === 0) return undefined;
  const current = runnable.findIndex((entry) => entry.value === highlighted);
  const last = runnable.length - 1;
  const at = (index: number): CommandKeyAction<Entry> | undefined => {
    const entry = runnable[index];
    return entry === undefined ? undefined : { kind: "highlight", entry, index };
  };
  switch (key) {
    case "ArrowDown":
      return at((current + 1) % runnable.length);
    case "ArrowUp":
      return at(current <= 0 ? last : current - 1);
    case "Home":
      return at(0);
    case "End":
      return at(last);
    case "Enter": {
      const entry = runnable[current >= 0 ? current : 0];
      return entry === undefined ? undefined : { kind: "run", entry };
    }
    default:
      return undefined;
  }
}

/** A run of a row's label, marked when it is the part the query matched. */
export interface CommandTextSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * A label split around the first case-insensitive occurrence of the trimmed
 * query, for a host that bolds what matched. No occurrence, or no query, is
 * one unmarked segment.
 */
export function commandTextSegments(text: string, query: string): readonly CommandTextSegment[] {
  const needle = query.trim().toLowerCase();
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle);
  if (at === -1) return [{ text, match: false }];
  const end = at + needle.length;
  return [
    ...(at > 0 ? [{ text: text.slice(0, at), match: false }] : []),
    { text: text.slice(at, end), match: true },
    ...(end < text.length ? [{ text: text.slice(end), match: false }] : []),
  ];
}

