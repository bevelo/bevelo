// A track seen without its carried keys: the rows a gap index counts over. Private to the
// pure layer; every gap, placement and shift reads rows through this one view.

import type { ItemTrack } from "@bevelo/runtime/geometry";

export interface Rows {
  /** Rows left once carried keys are removed. */
  readonly count: number;
  /** Track index of row `row`. */
  index(row: number): number;
  /** Key of row `row`. */
  key(row: number): string;
  /** Rows before track index `index`: the gap a key at `index` sits in. */
  rankOf(index: number): number;
  /** Carried slots in this track, ascending. */
  readonly carried: readonly number[];
}

export function rowsOf(track: ItemTrack, carried: ReadonlySet<string>): Rows {
  const slots: number[] = [];
  for (const key of carried) {
    const index = track.indexOf(key);
    if (index >= 0) slots.push(index);
  }
  slots.sort((a, b) => a - b);
  const index = (row: number): number => {
    let at = row;
    for (const slot of slots) {
      if (slot <= at) at += 1;
      else break;
    }
    return at;
  };
  return {
    count: track.count - slots.length,
    index,
    key: (row) => track.keyAt(index(row)),
    rankOf(at) {
      let before = 0;
      for (const slot of slots) {
        if (slot < at) before += 1;
        else break;
      }
      return at - before;
    },
    carried: slots,
  };
}
