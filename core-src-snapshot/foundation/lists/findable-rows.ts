// Findable rows are a foundation module: a table or list that renders only part of
// its data still has to answer the reader's "find in page" for the rows that are
// not mounted. The reference kit does that with hidden `until-found` stand-ins in
// the DOM; the part that is a decision rather than a browser trick is here — what
// a row's text is, which rows a query matches, and which match comes next when the
// reader presses Enter in the find bar.
//
// Kept out of the DOM on purpose: a stand-in layer is a rendering concern with one
// correct implementation per renderer, while matching and stepping are the same
// question everywhere and are testable with a list of strings.

import { foldSearchText } from "./filter";

/**
 * A row as the finder sees it: where it sits in the whole data set, and the text
 * it shows (one string, or the pieces a table's cells join into).
 * @experimental
 */
export interface FindableRow {
  readonly index: number;
  readonly text: string | readonly string[];
}

/**
 * The text find-in-page searches for a row: the pieces joined by a space.
 *
 * A space, not an empty string, because cells that are separate words must not be
 * glued into a new one: two cells "ab" and "cd" should not be found by typing
 * "abcd". The space is what the browser sees between two block elements anyway.
 * @experimental
 */
export function rowText(text: string | readonly string[]): string {
  return typeof text === "string" ? text : text.join(" ");
}

/**
 * The indexes of the rows a query matches, ascending.
 *
 * The query is folded like every other search here, so "cafe" finds "Café"; that
 * is a superset of the browser's own case-insensitive find, and a finder that
 * also reports accents is more useful than one that silently misses the row.
 * An empty query matches nothing — find-in-page with an empty box highlights
 * nothing either, and returning every row would make Enter jump to the top.
 * @experimental
 */
export function findRows(
  rows: readonly FindableRow[],
  query: string,
): readonly number[] {
  const needle = foldSearchText(query);
  if (needle === "") {
    return [];
  }
  const matches: number[] = [];
  for (const row of rows) {
    if (foldSearchText(rowText(row.text)).includes(needle)) {
      matches.push(row.index);
    }
  }
  return matches;
}

/**
 * The next match to reveal, going forward (1) or back (-1) from where the reader
 * is now. `from` is the row currently shown, and the search starts past it —
 * otherwise pressing Enter again would land on the same row and the find bar
 * would look broken.
 *
 * `matches` is expected ascending, as `findRows` returns it. Wrapping is the
 * default because a find bar that stops at the end of the page is a find bar
 * nobody uses twice; `wrap: false` is for a caller that is stepping through a
 * list to highlight a single row.
 * @experimental
 */
export function nextMatch(
  matches: readonly number[],
  from: number | null,
  direction: 1 | -1,
  options: { readonly wrap?: boolean } = {},
): number | null {
  if (matches.length === 0) {
    return null;
  }
  const wrap = options.wrap !== false;
  if (from === null) {
    return direction >= 0
      ? (matches[0] ?? null)
      : (matches[matches.length - 1] ?? null);
  }
  if (direction >= 0) {
    for (const match of matches) {
      if (match > from) {
        return match;
      }
    }
    return wrap ? (matches[0] ?? null) : null;
  }
  for (let at = matches.length - 1; at >= 0; at -= 1) {
    const match = matches[at];
    if (match !== undefined && match < from) {
      return match;
    }
  }
  return wrap ? (matches[matches.length - 1] ?? null) : null;
}
