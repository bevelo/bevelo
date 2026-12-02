// Ranges are where a calendar's maths meets a selection of ids, and neither the
// date package nor the selection domain can answer alone: the package knows an
// inclusive DateRange spans dates, the selection domain knows a range selects ids
// in list order, and a date picker needs the bridge — the ids a drag covers, the
// chips a set of chosen days collapses to, and what a monthly repeat means in a
// short month.
//
// Every function normalises first, because a reversed range is what a pointer
// drag produces before it has moved far enough, and a component that renders a
// reversed range must not have to branch. The normalised range is also the only
// thing a caller compares against; endpoints are inclusive, so January 1st to
// 5th is five days and two ranges that touch at one day are one run.
//
// The repeat is the one place with a policy, and it is stated rather than left to
// arithmetic: a range that runs the 15th to the 31st is the 15th to the 28th in
// February, or nothing at all when its first day does not exist there and the
// caller asked to skip. A range that already spans months is not a monthly
// repeat at all — it is a holiday span, and shifting both ends is a different
// operation that would silently change its length — so it answers undefined.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { daysInMonth, fromEpochDay, toEpochDay } from "@bevelo/date";
import { compareDays } from "./day";
import type { DayKey } from "./day";

/**
 * An inclusive range of days: both ends are in it.
 * @experimental
 */
export interface DayRange {
  readonly start: DayKey;
  readonly end: DayKey;
}

/**
 * A day with an id, the shape a list or a table already holds.
 * @experimental
 */
export interface DatedItem {
  readonly id: string;
  readonly day: DayKey;
}

/**
 * The range with its endpoints in order.
 *
 * A reversed range is a drag in progress, not a mistake, so this is the default
 * rather than the caller's responsibility. Fresh copies come out: a range handed
 * to a render must not expose the host's date objects to mutation.
 * @experimental
 */
export function normalizeDayRange(range: DayRange): DayRange {
  return compareDays(range.start, range.end) <= 0
    ? { start: { ...range.start }, end: { ...range.end } }
    : { start: { ...range.end }, end: { ...range.start } };
}

/**
 * Whether a day is inside the range, endpoints included.
 * @experimental
 */
export function rangeHas(range: DayRange, day: DayKey): boolean {
  const normalized = normalizeDayRange(range);
  const value = toEpochDay(day);
  return toEpochDay(normalized.start) <= value && value <= toEpochDay(normalized.end);
}

/**
 * The ids whose days fall inside the range, in the order the caller gave them.
 *
 * The caller's order, not the dates': a list renders in its own order, and a
 * selection that sorted itself by date would reorder the rows it highlights. A
 * repeated id appears once (a table can hold the same booking twice), and a day
 * outside the range is simply absent rather than represented.
 * @experimental
 */
export function idsInRange(items: readonly DatedItem[], range: DayRange): string[] {
  const normalized = normalizeDayRange(range);
  const start = toEpochDay(normalized.start);
  const end = toEpochDay(normalized.end);
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of items) {
    const epoch = toEpochDay(item.day);
    if (epoch < start || epoch > end || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    ids.push(item.id);
  }
  return ids;
}

/** A gap tolerance as whole days: fractions truncate, negative and NaN mean zero. */
function gapOf(maxGap: number | undefined): number {
  if (maxGap === undefined || !Number.isFinite(maxGap)) {
    return 0;
  }
  return Math.max(0, Math.trunc(maxGap));
}

/**
 * The runs the chosen days form, as ranges.
 *
 * Consecutive days merge, and a `maxGap` lets a run span a hole of that many
 * days — a summary chip that says "Jan 1st to 5th" may want to bridge the 3rd
 * when the 3rd is the only day not chosen, but two runs with a week between them
 * are two runs. The default of zero is the "adjacent" case: one range ending the
 * day before the next begins is continuous, and showing two chips for it would
 * be wrong.
 *
 * Order comes out ascending and duplicates collapse, because a set of selected
 * days has no order of its own to keep.
 * @experimental
 */
export function runsOfDays(
  days: readonly DayKey[],
  options: { readonly maxGap?: number } = {},
): DayRange[] {
  const gap = gapOf(options.maxGap);
  const spans: { start: number; end: number }[] = [];
  const order = days.map((day) => toEpochDay(day)).sort((a, b) => a - b);
  for (const epoch of order) {
    const last = spans[spans.length - 1];
    if (last !== undefined && epoch <= last.end) {
      continue;
    }
    if (last !== undefined && epoch - last.end <= gap + 1) {
      last.end = epoch;
      continue;
    }
    spans.push({ start: epoch, end: epoch });
  }
  return spans.map((span) => ({ start: fromEpochDay(span.start), end: fromEpochDay(span.end) }));
}

/**
 * The same merge applied to ranges a component already holds: overlapping or
 * nearly-touching ranges become one.
 *
 * `maxGap` counts the days a merged run may skip, exactly as in
 * {@link runsOfDays}, so "the 1st to the 5th" and "the 7th to the 9th" stay two
 * ranges but merge when the caller allows one missing day. The input array and
 * its dates are not mutated.
 * @experimental
 */
export function mergeDayRanges(
  ranges: readonly DayRange[],
  options: { readonly maxGap?: number } = {},
): DayRange[] {
  const gap = gapOf(options.maxGap);
  const sorted = ranges
    .map((range) => normalizeDayRange(range))
    .map((range) => ({ start: toEpochDay(range.start), end: toEpochDay(range.end) }))
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && span.start <= last.end + gap + 1) {
      last.end = Math.max(last.end, span.end);
      continue;
    }
    merged.push({ start: span.start, end: span.end });
  }
  return merged.map((span) => ({ start: fromEpochDay(span.start), end: fromEpochDay(span.end) }));
}

/**
 * What a monthly repeat means in one month, or undefined when it means nothing
 * there.
 *
 * A repeat is a day-of-month span: the 15th to the 31st is 15th to 28th in
 * February, and the 1st to the 3rd is itself every month. `onShortMonth` decides
 * the case where the span's *first* day does not exist in the target month —
 * `"clamp"` (the default) makes it the last day, `"skip"` cancels the occurrence,
 * because a repeat that must start on the 30th has no occurrence in February at
 * all. A range that spans months answers undefined: it is not a repeat, and
 * shifting both ends by whole months would quietly change how long it lasts.
 *
 * `month` is any day of the target month; the day itself is ignored.
 * @experimental
 */
export function monthlyOccurrence(
  range: DayRange,
  month: DayKey,
  options: { readonly onShortMonth?: "clamp" | "skip" } = {},
): DayRange | undefined {
  const normalized = normalizeDayRange(range);
  const { start, end } = normalized;
  if (start.year !== end.year || start.month !== end.month) {
    return undefined;
  }
  const length = daysInMonth(month.year, month.month);
  if ((options.onShortMonth ?? "clamp") === "skip" && start.day > length) {
    return undefined;
  }
  const first = Math.min(start.day, length);
  // The end keeps the span where it can and clamps where it cannot, but never
  // ends up before the start: a span whose both ends are past the month's length
  // is one day (the last), not a reversed range.
  const last = Math.max(first, Math.min(end.day, length));
  return {
    start: { year: month.year, month: month.month, day: first },
    end: { year: month.year, month: month.month, day: last },
  };
}