// A track seen without its carried keys: the rows a gap index counts over. Private to the
// pure layer; every gap, placement and shift reads rows through this one view.

import type { ItemTrack } from "@bevelo/runtime/geometry";

export interface Rows {
  readonly count: number;
  index(row: number): number;
  key(row: number): string;
  rankOf(index: number): number;
  hasCarried(slot: number): boolean;
  readonly carried: readonly number[];
}

function buildRows(track: ItemTrack, slots: number[]): Rows {
  const only = slots.length === 1 ? slots[0]! : -1;
  const index =
    only >= 0
      ? (r: number) => (r >= only ? r + 1 : r)
      : (r: number) => {
          let at = r;
          for (const s of slots) {
            if (s <= at) at += 1;
            else break;
          }
          return at;
        };
  return {
    count: track.count - slots.length,
    index,
    key: (r) => track.keyAt(index(r)),
    rankOf:
      only >= 0
        ? (at) => (at > only ? at - 1 : at)
        : (at) => {
            let b = 0;
            for (const s of slots) {
              if (s < at) b += 1;
              else break;
            }
            return at - b;
          },
    hasCarried: only >= 0 ? (s) => s === only : (s) => slots.includes(s),
    carried: slots,
  };
}

let cTrack: ItemTrack | undefined;
let cKey: object | undefined;
let cRows: Rows | undefined;

function cachedRows(track: ItemTrack, keyObj: object, items: Iterable<string>): Rows {
  if (track === cTrack && keyObj === cKey && cRows !== undefined) return cRows;
  const slots: number[] = [];
  for (const key of items) {
    const idx = track.indexOf(key);
    if (idx >= 0) slots.push(idx);
  }
  if (slots.length > 1) slots.sort((a, b) => a - b);
  cTrack = track;
  cKey = keyObj;
  return (cRows = buildRows(track, slots));
}

export function rowsOf(track: ItemTrack, carried: ReadonlySet<string>): Rows {
  return cachedRows(track, carried, carried);
}

export function rowsFor(track: ItemTrack, carriedKeys: readonly string[]): Rows {
  return cachedRows(track, carriedKeys, carriedKeys);
}
