// Which selected ids survive a change to the list. A filter, a sort, a refresh
// and a delete all replace the list under a selection, and the question "is this
// id still selected" has no answer inside the list: the id may be gone, may have
// moved, or may be hidden by a filter the selection should outlive.
//
// The rejected alternative is intersecting the selection with the new list
// wherever it matters, which sounds like one line and is three decisions hidden
// in that line: whether a selected id the list no longer names is dropped or
// kept, what order the result is in, and whether a range's anchor still exists.
// Every caller that writes the line decides them differently, and the bug is
// always the same one — a Shift range that starts from nothing after a search.

/**
 * What a change to the list does to selected ids it does not name.
 * @experimental
 */
export type OutsideSelection =
  /**
   * Removes them. What a listbox needs: a selection it cannot render must not be
   * reported to the host, and a form must not submit a value the user cannot
   * see.
   */
  | "drop"
  /**
   * Keeps them, after the ids the list does name. What a table with a column
   * filter needs: narrowing the view is a question, not a deselection, and a
   * value picked before the filter must survive it.
   */
  | "keep";

/**
 * What `reconcileSelection` may be told about the change.
 * @experimental
 */
export interface ReconcileOptions {
  /** What happens to selected ids the list does not name. Defaults to `"drop"`. */
  readonly outside?: OutsideSelection;
  /** The id the current Shift range starts from, if any. */
  readonly anchor?: string | null;
}

/**
 * The selection after a list change, and what the change did to it.
 * @experimental
 */
export interface ReconciledSelection {
  /** The selection to store: ids the list names, in list order, then any kept outsiders. */
  readonly selected: readonly string[];
  /** Ids that were selected and are not any more, so the host can report them. */
  readonly dropped: readonly string[];
  /** Selected ids the new list does not name, whether or not they were kept. */
  readonly outside: readonly string[];
  /** The anchor to use next: the id when it is still selected, else null — a range cannot start from a key that is gone. */
  readonly anchor: string | null;
}

/**
 * The selection after the list became `keys`.
 *
 * Keys the list names come back in list order, not in their previous order,
 * because everything a selection drives downstream — Shift ranges, "select the
 * next one", what a screen reader reads — is defined against the list. The
 * previous order of the surviving keys is not information anyone can use.
 *
 * A list that names one id twice yields one id: two rows claiming one key is a
 * caller bug this function cannot fix, and reporting the duplicate would make
 * the selection's length disagree with the number of selected rows.
 * @experimental
 */
export function reconcileSelection(
  previous: readonly string[],
  keys: readonly string[],
  options: ReconcileOptions = {},
): ReconciledSelection {
  const selected = new Set(previous);
  const named = new Set<string>();
  const inside: string[] = [];
  for (const key of keys) {
    if (named.has(key)) {
      continue;
    }
    named.add(key);
    if (selected.has(key)) {
      inside.push(key);
    }
  }
  const outsiders: string[] = [];
  const seen = new Set<string>();
  for (const key of previous) {
    if (seen.has(key) || named.has(key)) {
      continue;
    }
    seen.add(key);
    outsiders.push(key);
  }
  const keep = options.outside === "keep";
  const anchor = options.anchor ?? null;
  const selection = keep ? [...inside, ...outsiders] : inside;
  return {
    selected: selection,
    dropped: keep ? [] : outsiders,
    outside: outsiders,
    anchor: anchor !== null && selection.includes(anchor) ? anchor : null,
  };
}

/**
 * The keys of `keys` that `present` does not hold, each named once.
 *
 * A selection that names one id twice is a caller bug, and reporting it twice
 * would make a change event claim two changes; naming it once keeps "added 1,
 * removed 1" honest.
 */
function unmatchedBy(keys: readonly string[], present: ReadonlySet<string>): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (!present.has(key)) {
      found.push(key);
    }
  }
  return found;
}

/**
 * What a selection gained and lost, in the order each side was listed.
 *
 * Kept apart from `reconcileSelection` because it is the other half of a change
 * event: the reconciler says what the selection is now, this says what to tell
 * the listener, and a host that only needs one of them should not compute the
 * other.
 * @experimental
 */
export function selectionDiff(
  previous: readonly string[],
  next: readonly string[],
): { readonly added: readonly string[]; readonly removed: readonly string[] } {
  const before = new Set(previous);
  const after = new Set(next);
  const added = unmatchedBy(next, before);
  const removed = unmatchedBy(previous, after);
  return { added, removed };
}
