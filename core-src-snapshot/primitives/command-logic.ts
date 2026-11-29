// The pure logic of the `command` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { matchesQuery, rankItems } from "../foundation/lists";
import type { AttrValue, Child } from "../description";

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
//    controlled query would be write-only, so the callback exists even though
//    the brief did not list it.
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
// @stable — follows semver.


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

/** Decides whether an item matches the query. Pure, so a host can replace it. */
/** The bit of a shortcuts registry the palette uses; see @ui-kit/shortcuts. */
export interface ShortcutRegistrar {
  register(
    keys: string,
    handler: (event: KeyboardEvent) => void,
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

type CommandStates = "closed" | "open";

interface CommandEvents {
  open: { reason: CommandDismissReason };
  close: { reason: CommandDismissReason };
  toggle: { reason: CommandDismissReason };
  sync: { open: boolean };
}

/** The machine's context is empty: the state name is the whole truth. */
type NoContext = Record<never, never>;

/** One rendered option, tagged with where it sits in the filtered tree. */
interface FlatOption {
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly item: CommandItem;
}

