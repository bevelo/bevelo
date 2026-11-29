// Type-ahead is a foundation module: typing letters to reach a row is one
// behaviour with one buffer, and every list that has it — listbox, combobox,
// select, tree, command menu — keeps its own copy of the same three rules. The
// reference kit drives it from a listbox engine that also measures, scrolls and
// filters; here it is a buffer in and a target out, which is all a type-ahead is.
//
// The rules are the ones a person actually tests. A letter starts a search; the
// next letter extends it while the extension still matches, and restarts it when
// it does not (typing "ba" then "n" searches "ban", not "banana"); pressing the
// same letter again cycles to the next row that starts with it; and a letter that
// matches nothing is not claimed, so the key falls through to whatever contains
// the list. Matching is prefix-only and folded like every other search here, so
// "caf" reaches "Café" and a person never has to type the accent.

import { foldSearchText } from "./filter";
import type { KeyStroke, NavigableRow } from "./keyboard";

/**
 * A row as type-ahead sees it: the id it navigates to, whether it can be reached,
 * and the text a person types at.
 * @experimental
 */
export interface TypeaheadRow extends NavigableRow {
  /** The text typed at. A row without a label cannot be reached by typing: an id
   * is host identity and may be a slug the reader never sees. */
  readonly label?: string;
}

/**
 * What one keystroke did to the buffer and the highlight. `claimed` is the
 * decision a component needs: a printable key that moved nothing belongs to the
 * widget around the list (a combobox's own typing), so the list must not consume
 * it.
 * @experimental
 */
export interface TypeaheadStep {
  /** The buffer after this keystroke: extended, restarted, or empty when nothing
   * matched. */
  readonly buffer: string;
  /** The row to move the highlight to, or null when nothing matched. */
  readonly target: string | null;
  /** Whether the list should consume the key: it only consumes one that moved the
   * highlight. */
  readonly claimed: boolean;
}

/** Whether a row can be reached by typing. */
function typable(row: TypeaheadRow | undefined, needle: string): boolean {
  if (row === undefined || row.disabled === true || row.label === undefined) {
    return false;
  }
  return foldSearchText(row.label).startsWith(needle);
}

/** The first reachable row whose folded label starts with the needle, searching
 * past the highlighted row and wrapping once unless the caller turned wrapping
 * off.
 *
 * The scan walks the rows themselves rather than the rows that match, because the
 * highlighted row need not match the letter being typed: it still bounds where
 * "next" means. Searching only the matches would wrap back to the first match of
 * the letter and move the highlight upwards instead of onwards. */
function searchFrom(
  rows: readonly TypeaheadRow[],
  from: string | null,
  needle: string,
  wrap: boolean,
): string | null {
  if (needle === "") {
    return null;
  }
  const position = from === null ? -1 : rows.findIndex((row) => row.id === from);
  // Past the highlighted row, which is what makes pressing the same letter again
  // cycle through the rows that share it instead of standing still on the first.
  for (let index = position + 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (typable(row, needle)) {
      return row?.id ?? null;
    }
  }
  if (!wrap || position < 0) {
    return null;
  }
  for (let index = 0; index < position; index += 1) {
    const row = rows[index];
    if (typable(row, needle)) {
      return row?.id ?? null;
    }
  }
  return null;
}

/**
 * What typing `text` does to the search that has already been typed.
 *
 * `typed` is the buffer so far, `from` the row the highlight is on, and `text`
 * the key that just arrived. When extending the buffer stops matching, the new
 * character starts a fresh search — that is what lets "ban" follow "ba" and still
 * let "banana" be reached after a pause without a clock deciding it. A clock is
 * the alternative the reference kit does not use either: a timer would make the
 * same two keystrokes behave differently on a slow machine, and this kit keeps
 * wall time out of components.
 * @experimental
 */
export function typeaheadStep(
  rows: readonly TypeaheadRow[],
  from: string | null,
  typed: string,
  text: string,
  options: { readonly wrap?: boolean } = {},
): TypeaheadStep {
  const wrap = options.wrap !== false;
  const extended = foldSearchText(typed + text);
  const target = searchFrom(rows, from, extended, wrap);
  if (target !== null) {
    return { buffer: typed + text, target, claimed: true };
  }
  // The extension failed, so this keystroke starts over: "ba" then "x" searches
  // "x", not "bax" and not nothing.
  if (typed !== "") {
    const fresh = searchFrom(rows, from, foldSearchText(text), wrap);
    if (fresh !== null) {
      return { buffer: text, target: fresh, claimed: true };
    }
  }
  return { buffer: "", target: null, claimed: false };
}

/**
 * Whether a key stroke is one type-ahead should be given at all. Separate from
 * {@link typeaheadStep} because a component decides it in its key handler, and a
 * Space on a list with real focus chooses rather than types.
 * @experimental
 */
export function isTypeaheadKey(stroke: KeyStroke): boolean {
  return (
    [...stroke.key].length === 1 &&
    stroke.ctrlKey !== true &&
    stroke.metaKey !== true &&
    stroke.altKey !== true
  );
}
