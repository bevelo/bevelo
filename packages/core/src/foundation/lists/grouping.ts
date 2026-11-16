// Grouping is a foundation module: a list with headings is the same question
// twice over. A table of contents buckets rows into their sections; a command
// palette has headings whose rows a query can empty. The reference kit keeps the
// bucketing inside its listbox engine, next to filtering, so the two decisions
// cannot be used apart; here they are separate functions over arrays.
//
// Two shapes, because lists disagree about headings. `groupItems` collects every
// row under its section wherever it appears in the data, which is what a menu of
// named groups wants. `sectionItems` keeps the data's own order and starts a new
// run whenever the heading changes, which is what a listbox whose rows carry a
// `group` field wants — a heading named again later becomes a second heading,
// because the row order is what a screen reader reads.

/**
 * A named group of items, in the order the groups are shown.
 * @experimental
 */
export interface ItemGroup<T> {
  readonly key: string;
  readonly items: readonly T[];
}

/**
 * A run of consecutive items sharing a heading; `undefined` is a run of
 * ungrouped items. Consecutive equal headings are one section, and a heading
 * that reappears further down starts another.
 * @experimental
 */
export interface ItemSection<T> {
  readonly group: string | undefined;
  readonly items: readonly T[];
}

/**
 * Items bucketed by their group, groups in display order, empty groups dropped.
 *
 * `order` is the display order the host asked for, like the section list a page
 * was built from; groups it does not name follow in the order their first item
 * appears. A named group with no items is simply absent — a heading with nothing
 * under it is noise, which is exactly what a filter leaves behind.
 *
 * Rows with no group belong to no group, so a list that mixes grouped and
 * ungrouped rows uses {@link sectionItems}, which can represent "no heading".
 * @experimental
 */
export function groupItems<T>(
  items: readonly T[],
  groupOf: (item: T) => string,
  options: { readonly order?: readonly string[] } = {},
): readonly ItemGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = groupOf(item);
    const bucket = buckets.get(key);
    if (bucket === undefined) {
      buckets.set(key, [item]);
    } else {
      bucket.push(item);
    }
  }
  const groups: ItemGroup<T>[] = [];
  const taken = new Set<string>();
  for (const key of options.order ?? []) {
    if (taken.has(key)) {
      continue;
    }
    taken.add(key);
    const bucket = buckets.get(key);
    if (bucket !== undefined) {
      groups.push({ key, items: bucket });
    }
  }
  for (const [key, bucket] of buckets) {
    if (!taken.has(key)) {
      groups.push({ key, items: bucket });
    }
  }
  return groups;
}

/**
 * Consecutive runs of items by heading, keeping the data's own order. Ungrouped
 * items are their own runs, so a list that mixes them with headings still
 * renders in the order the host wrote.
 *
 * Grouping consecutive runs instead of bucketing is what keeps a listbox honest:
 * the DOM order is the screen reader's order, and reordering rows into buckets
 * would move them under the reader's focus.
 * @experimental
 */
export function sectionItems<T>(
  items: readonly T[],
  groupOf: (item: T) => string | undefined,
): readonly ItemSection<T>[] {
  const sections: { group: string | undefined; items: T[] }[] = [];
  for (const item of items) {
    const group = groupOf(item);
    const last = sections[sections.length - 1];
    if (last !== undefined && last.group === group) {
      last.items.push(item);
    } else {
      sections.push({ group, items: [item] });
    }
  }
  return sections;
}
