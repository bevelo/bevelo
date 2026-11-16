// Navigation is a foundation module: listbox, combobox, autocomplete, select,
// tree and command menu all move one highlight through one list of ids, and all of
// them get the details wrong in the same three ways — disabled rows that can be
// reached, an end that either wraps or traps, and Home/End that is the caret's key
// in one widget and the list's in another. The reference kit splits this between a
// listbox engine and a keyboard adapter; here it is a key in, an intent out, and a
// list stepped through, so a component can test its contract without an event.
//
// Two decisions shape the module. It takes a key stroke, not an event: a
// KeyboardEvent satisfies the shape structurally, so a component passes its event
// and a test passes `{ key: "ArrowDown" }` (rejected alternative: taking
// KeyboardEvent, which makes the decisions DOM-bound and untestable in node). And
// it navigates by *enabled* position, not by index, so a page of ten rows is ten
// rows the user can actually land on rather than ten slots of which some are
// skipped.

/**
 * The least a key stroke has to say. A `KeyboardEvent` fits as it is, modifiers
 * included.
 * @experimental
 */
export interface KeyStroke {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * The least a row has to say to be navigated: an id, and whether it can be
 * reached. A label is not needed for moving — type-ahead asks for it separately.
 * @experimental
 */
export interface NavigableRow {
  readonly id: string;
  readonly disabled?: boolean;
}

/** How far PageUp and PageDown move: ten rows, the APG's listbox and combobox
 * convention. Exported because a caller's own "page" may need to agree with it. */
export const DEFAULT_PAGE_SIZE = 10;

/** A move: a count of enabled rows, or one end of the list. */
export type ListStep = number | "first" | "last";

/**
 * How the keys are read.
 * @experimental
 */
export interface ListIntentOptions {
  /** Whether Ctrl+N and Ctrl+P step the list, as the platform's text fields do.
   * True on Apple platforms, false elsewhere, because Ctrl+P is print there. */
  readonly apple?: boolean;
  /** How far PageUp and PageDown move; defaults to {@link DEFAULT_PAGE_SIZE}. */
  readonly pageSize?: number;
  /** Whether Home and End belong to the list. A text field keeps them for its
   * caret and passes false; a list with real focus passes true, which is the
   * default. */
  readonly homeEnd?: boolean;
}

/**
 * What a key asks a list to do: move the highlight, activate the highlighted row,
 * or start typing at the list.
 * @experimental
 */
export type ListIntent =
  | { readonly kind: "move"; readonly step: ListStep }
  | { readonly kind: "activate" }
  | { readonly kind: "type"; readonly text: string };

/** A page size that can move: a positive whole number of rows, or the default. A
 * host that passes what a measurement returned gets a page rather than a step of
 * NaN, which would leave the highlight where it is and look like a broken key. */
function pageOf(options: ListIntentOptions): number {
  const page = options.pageSize ?? DEFAULT_PAGE_SIZE;
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : DEFAULT_PAGE_SIZE;
}

/**
 * The intent behind a key stroke, or undefined for a key the list has no opinion
 * about — Escape, Tab, a shortcut. The caller decides what opening, closing and
 * dismissing mean; this function only says where the highlight goes.
 *
 * Alt with an arrow is deliberately not special-cased: a combobox uses it to open
 * or close its panel, and it must see the key before asking for a step. Meta with
 * an arrow jumps to the end, which is what the platform's own lists do.
 * @experimental
 */
export function listIntent(
  stroke: KeyStroke,
  options: ListIntentOptions = {},
): ListIntent | undefined {
  const { key } = stroke;
  switch (key) {
    case "ArrowDown":
      return { kind: "move", step: stroke.metaKey === true ? "last" : 1 };
    case "ArrowUp":
      return { kind: "move", step: stroke.metaKey === true ? "first" : -1 };
    case "PageDown":
      return { kind: "move", step: pageOf(options) };
    case "PageUp":
      return { kind: "move", step: -pageOf(options) };
    case "Home":
      return options.homeEnd === false ? undefined : { kind: "move", step: "first" };
    case "End":
      return options.homeEnd === false ? undefined : { kind: "move", step: "last" };
    case "Enter":
    case " ":
    case "Spacebar":
      return { kind: "activate" };
    default:
      break;
  }
  if (
    options.apple === true &&
    stroke.ctrlKey === true &&
    stroke.metaKey !== true &&
    stroke.altKey !== true &&
    stroke.shiftKey !== true
  ) {
    if (key === "n") {
      return { kind: "move", step: 1 };
    }
    if (key === "p") {
      return { kind: "move", step: -1 };
    }
  }
  // One printable character with no command modifier: type-ahead, which the list
  // owns only when it has real focus. A key with Alt or Ctrl is a shortcut, and a
  // multi-character key is a named key like "Escape".
  if (
    [...key].length === 1 &&
    stroke.ctrlKey !== true &&
    stroke.metaKey !== true &&
    stroke.altKey !== true
  ) {
    return { kind: "type", text: key };
  }
  return undefined;
}

/** The ids the keyboard can reach, in list order, each once. Duplicates in the
 * data are not a navigation problem — one row is one id — and a set is what
 * select-all needs. */
function enabledIdsOf(rows: readonly NavigableRow[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.disabled !== true && !seen.has(row.id)) {
      seen.add(row.id);
      ids.push(row.id);
    }
  }
  return ids;
}

/**
 * The ids a list can navigate to, in list order.
 * @experimental
 */
export function enabledIds(rows: readonly NavigableRow[]): string[] {
  return enabledIdsOf(rows);
}

/**
 * The id of the first row that can be reached, or null when no row can.
 * @experimental
 */
export function firstEnabledId(rows: readonly NavigableRow[]): string | null {
  return enabledIdsOf(rows)[0] ?? null;
}

/**
 * The id of the last row that can be reached, or null when no row can.
 * @experimental
 */
export function lastEnabledId(rows: readonly NavigableRow[]): string | null {
  const ids = enabledIdsOf(rows);
  return ids[ids.length - 1] ?? null;
}

/**
 * Where a row sits in the data as given, or -1. Indexes count every row,
 * disabled ones included, because they are what ARIA's set position describes;
 * navigation counts only the reachable ones.
 * @experimental
 */
export function rowIndex(rows: readonly NavigableRow[], id: string): number {
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index]?.id === id) {
      return index;
    }
  }
  return -1;
}

/**
 * The id one step away from `from`, skipping rows that cannot be reached.
 *
 * A list with no reachable row answers null: there is nowhere to go, and a
 * highlight on a disabled row is worse than none. When `from` is not in the list
 * — the row was filtered out under the reader — a forward step lands on the first
 * reachable row and a backward step on the last, which is what reopening a list
 * does. An end clamps rather than clearing the highlight when `wrap` is false,
 * because a cleared highlight makes aria-activedescendant name nothing while the
 * reader is still pressing the key.
 * @experimental
 */
export function moveTarget(
  rows: readonly NavigableRow[],
  from: string | null,
  step: ListStep,
  options: { readonly wrap?: boolean } = {},
): string | null {
  const ids = enabledIdsOf(rows);
  if (ids.length === 0) {
    return null;
  }
  if (step === "first") {
    return ids[0] ?? null;
  }
  if (step === "last") {
    return ids[ids.length - 1] ?? null;
  }
  const at = from === null ? -1 : ids.indexOf(from);
  if (!Number.isFinite(step)) {
    return at >= 0 ? (ids[at] ?? null) : (ids[0] ?? null);
  }
  // A step larger than the list is still a move: with wrapping it lands where the
  // remainder does, and without it on the end.
  const count = Math.trunc(Math.abs(step));
  if (at < 0) {
    return step >= 0 ? (ids[0] ?? null) : (ids[ids.length - 1] ?? null);
  }
  if (count === 0) {
    return ids[at] ?? null;
  }
  const offset = step >= 0 ? count : -count;
  if (options.wrap !== false) {
    const next = (((at + offset) % ids.length) + ids.length) % ids.length;
    return ids[next] ?? null;
  }
  const clamped = Math.min(ids.length - 1, Math.max(0, at + offset));
  return ids[clamped] ?? null;
}
