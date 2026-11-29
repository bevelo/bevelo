// Filtering is a foundation module: every list with a query — combobox,
// autocomplete, command palette, a table of contents — asks the same three
// questions. Does this row match what was typed, how well, and what counts as the
// same letter? The reference kit answers them inside its listbox engine, wired to
// that engine's stores; here they are functions over an array, so a host that only
// wants "does this label match" does not have to build a list to find out.
//
// Matching folds case and accents, because a person typing "cafe" expects "Café"
// and one typing "Café" expects "cafe": the fold happens once per text, at the
// boundary, rather than in each caller's predicate. A query that matches nothing
// answers with an empty list — not the unfiltered one, which would tell a reader
// their search succeeded when it did not.

/**
 * The text a row is matched by: its label, or its label plus whatever else the
 * host wants searched, like a keyword or a path. Several pieces are scored
 * separately, so a "starts with" rank stays meaningful for each one.
 * @experimental
 */
export type TextOf<T> = (item: T) => string | readonly string[];

// How well a piece matches. These are ranks, not percentages: callers compare
// them, and a printed score would suggest a precision this cannot have.
const EXACT = 4;
const PREFIX = 3;
const WORD = 2;
const PART = 1;

/**
 * Folds text the way a reader's eye folds it: lowercase, accents stripped,
 * whitespace collapsed to single spaces.
 *
 * NFD then dropping the combining marks is what makes "é" and "e" the same
 * letter; a hand-written table of accented characters would be wrong for every
 * script outside Latin. Lowercasing is the runtime's `toLowerCase`, not a
 * locale-aware one, because the same query has to fold to the same bytes on the
 * server and in the browser (rejected alternative: `toLocaleLowerCase`, which
 * makes the result depend on where the page runs). A runtime whose normalisation
 * is missing still folds case and space rather than throwing inside a render.
 * @experimental
 */
export function foldSearchText(text: string): string {
  const lower = typeof text === "string" ? text.toLowerCase() : "";
  let stripped = lower;
  try {
    stripped = lower.normalize("NFD").replace(/\p{M}/gu, "");
  } catch {
    // An engine without String.prototype.normalize keeps the accented text; it
    // matches itself, which is still a total answer.
  }
  return stripped.replace(/[\s\u00a0\u202f]+/gu, " ").trim();
}

/**
 * Whether text matches the query at all: a folded substring, with an empty query
 * matching everything.
 * @experimental
 */
export function matchesQuery(text: string, query: string): boolean {
  const needle = foldSearchText(query);
  return needle === "" || foldSearchText(text).includes(needle);
}

/**
 * How well one piece of text matches: 0 for no match, then 1 for a substring,
 * 2 for a word start, 3 for a prefix and 4 for the whole text. An empty query
 * scores everything the same, so a caller that ranks with it gets the list back
 * in its own order.
 *
 * A word start is what makes typing "but" find "Save and continue button" as a
 * better match than "contribute", which contains the letters in the middle.
 * @experimental
 */
export function matchScore(text: string, query: string): number {
  const needle = foldSearchText(query);
  if (needle === "") {
    return PART;
  }
  const folded = foldSearchText(text);
  if (folded === needle) {
    return EXACT;
  }
  if (!folded.includes(needle)) {
    return 0;
  }
  if (folded.startsWith(needle)) {
    return PREFIX;
  }
  return folded.includes(` ${needle}`) ? WORD : PART;
}

/** The best score any of an item's pieces gets, so a keyword never hides a label. */
function scorePieces(pieces: string | readonly string[], query: string): number {
  if (typeof pieces === "string") {
    return matchScore(pieces, query);
  }
  let best = 0;
  for (const piece of pieces) {
    const score = matchScore(piece, query);
    if (score > best) {
      best = score;
    }
  }
  return best;
}

/**
 * The rows a query leaves, in their original order: the filter a combobox and an
 * autocomplete apply, where ranking would move a row under the reader's eyes
 * while they are still typing. An empty query returns every row, as a copy — the
 * caller may sort or store what it gets back.
 * @experimental
 */
export function filterItems<T>(
  items: readonly T[],
  query: string,
  textOf: TextOf<T>,
): T[] {
  if (foldSearchText(query) === "") {
    return [...items];
  }
  return items.filter((item) => scorePieces(textOf(item), query) > 0);
}

/**
 * The rows a query leaves, best first: the ranking a command palette applies,
 * where the row the reader meant should be the first one Enter runs. Ties keep
 * their original order, because a shuffled tie would make the palette's first row
 * depend on the engine's sort.
 *
 * An empty query returns every row in its own order rather than ranking by
 * nothing, which is the same list a reader expects before they type.
 * @experimental
 */
export function rankItems<T>(
  items: readonly T[],
  query: string,
  textOf: TextOf<T>,
): T[] {
  if (foldSearchText(query) === "") {
    return [...items];
  }
  const scored: { readonly item: T; readonly score: number; readonly order: number }[] = [];
  items.forEach((item, order) => {
    const score = scorePieces(textOf(item), query);
    if (score > 0) {
      scored.push({ item, score, order });
    }
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map((entry) => entry.item);
}
