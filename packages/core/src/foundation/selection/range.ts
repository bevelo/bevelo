// Range selection is one arithmetic every multi-select repeats: given the keys
// in order, an anchor where a Shift range started, and the key the user moved
// to, which keys are selected now. It is pure, so a listbox, a tree and a table
// cannot disagree about what Shift+Arrow does at the ends, and it is testable
// without a list, a DOM or a render.
//
// The rejected alternative is a model that keeps a live selection list and
// mutates it per event. It has no answer for "what would a Shift+click select
// here", so a component that previews a range while the pointer moves computes
// the same range a second time, slightly differently.
//
// Two words carry the whole model. The **anchor** is the end of a range that
// stays put: it is set by every choice made without Shift. The **pivot** is the
// end that moves with Shift. Extending and shrinking are the same call with a
// pivot on the other side of the anchor, which is why one function covers both.
//
// A selection is a list, and every function here keeps the order it was given
// and appends new keys: the caller renders in list order anyway, and a stable
// order is what lets an unchanged selection compare equal and fire no change
// event.

/**
 * Where a Shift range starts, and what it adds to.
 * @experimental
 */
export interface RangeAnchor {
  /** The key the range starts from. */
  readonly key: string;
  /** The selection when the anchor was set, which a range extends rather than replaces. */
  readonly base: readonly string[];
}

/**
 * What `rangeSelection` may be told about the range it builds.
 * @experimental
 */
export interface RangeOptions {
  /**
   * Whether the range adds to `anchor.base`. Defaults to true, the file-manager
   * behaviour: extend a range, extend it again, and only the range changes.
   * `false` drops what was selected before the anchor, which is what a Shift
   * press on a list with nothing selected should do.
   */
  readonly additive?: boolean;
  /** Whether a key can join the range. Defaults to every key. */
  readonly selectable?: (key: string) => boolean;
}

/** Every key from one key to another, both included, in either direction. */
function keysBetween(order: readonly string[], from: string, to: string): string[] {
  const start = order.indexOf(from);
  const end = order.indexOf(to);
  if (start === -1 || end === -1) {
    return [];
  }
  return order.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/**
 * The selection a Shift range makes: the anchor's base unless the range
 * replaces the selection, plus every key between the anchor and the pivot that
 * can be selected.
 *
 * A key both lists name appears once, in its base position, so extending a
 * range back over part of itself leaves the selection's order untouched and the
 * component re-renders nothing.
 * @experimental
 */
export function rangeSelection(
  order: readonly string[],
  anchor: RangeAnchor,
  pivot: string,
  options: RangeOptions = {},
): string[] {
  const selectable = options.selectable ?? (() => true);
  const range = keysBetween(order, anchor.key, pivot).filter((key) => selectable(key));
  const base = (options.additive ?? true) ? anchor.base : [];
  const kept = new Set(base);
  return [...base, ...range.filter((key) => !kept.has(key))];
}

/**
 * The selection with a key added, or removed when it is already there.
 * @experimental
 */
export function toggledSelection(selected: readonly string[], key: string): string[] {
  return selected.includes(key)
    ? selected.filter((item) => item !== key)
    : [...selected, key];
}

/**
 * Every key in the order, or none of them once they all are — Ctrl+A pressed
 * twice, which is the only way a keyboard user can clear a long selection.
 *
 * Keys that can be selected keep whatever state they had when it selects, and a
 * selected key the order does not name (a filter hid it) is left alone rather
 * than quietly dropped: a shortcut may not lose a selection it cannot see.
 * @experimental
 */
export function toggleAll(selected: readonly string[], order: readonly string[]): string[] {
  const current = new Set(selected);
  const universe = new Set<string>();
  for (const key of order) {
    universe.add(key);
  }
  const all = [...universe];
  if (all.length > 0 && all.every((key) => current.has(key))) {
    return selected.filter((key) => !universe.has(key));
  }
  return [...selected, ...all.filter((key) => !current.has(key))];
}

/**
 * The selection inverted over the order: every key that was not selected is,
 * and every key that was is not.
 *
 * Inversion is defined over the order, so a selected key the order does not name
 * is not part of the universe and stays selected — dropping it would be data
 * loss dressed as an operation, and a filter is not the user asking to forget.
 * @experimental
 */
export function invertSelection(selected: readonly string[], order: readonly string[]): string[] {
  const current = new Set(selected);
  const universe = new Set<string>();
  const flipped: string[] = [];
  for (const key of order) {
    if (universe.has(key)) {
      continue;
    }
    universe.add(key);
    if (!current.has(key)) {
      flipped.push(key);
    }
  }
  return [...selected.filter((key) => !universe.has(key)), ...flipped];
}

/**
 * Whether two key lists hold the same keys in the same order.
 *
 * This is the check that stops an unchanged selection from firing a change
 * event, so it compares order too: a selection that merely reordered is not a
 * change the host asked to hear about, but it is a different value to store.
 * @experimental
 */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((key, index) => key === b[index]);
}
