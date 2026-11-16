// Inclusive date ranges.
//
// A range is `start`..`end` with both ends included, because that is what a
// person selecting dates means ("the 3rd through the 5th" is three days). Half
// open ranges are a storage convention, not a UI one; converting at the edge is
// cheaper than making every length off by one.
//
// Every function normalizes its inputs first, so calling with a reversed range
// (which happens while dragging a selection) is well defined rather than a bug.
//
// @stable — follows semver.

import { assertValidDate } from "./internal";
import { fromEpochDay, toEpochDay } from "./civil";
import type { CivilDate } from "./civil";
import { eachDay } from "./arithmetic";

/** An inclusive range of civil dates. */
export type DateRange = {
  start: CivilDate;
  end: CivilDate;
};

/**
 * Orders the endpoints, returning a fresh range. Reversed ranges come out of a
 * pointer drag before the user has dragged far enough, so normalizing is the
 * default rather than the caller's responsibility.
 */
export function normalizeRange(range: DateRange): DateRange {
  assertValidDate(range.start);
  assertValidDate(range.end);
  return toEpochDay(range.start) <= toEpochDay(range.end)
    ? { start: { ...range.start }, end: { ...range.end } }
    : { start: { ...range.end }, end: { ...range.start } };
}

/** True when `date` is inside the range, endpoints included. */
export function rangeContains(range: DateRange, date: CivilDate): boolean {
  const normalized = normalizeRange(range);
  const value = toEpochDay(date);
  return toEpochDay(normalized.start) <= value && value <= toEpochDay(normalized.end);
}

/**
 * True when the two ranges share at least one day.
 *
 * Inclusive endpoints mean ranges that touch (one ends the day before the other
 * starts) do not overlap; that distinction is what mergeRanges uses.
 */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  const left = normalizeRange(a);
  const right = normalizeRange(b);
  return (
    toEpochDay(left.start) <= toEpochDay(right.end) && toEpochDay(right.start) <= toEpochDay(left.end)
  );
}

/**
 * The days both ranges contain, or undefined when they are disjoint.
 *
 * Undefined rather than an empty range: an empty inclusive range has no
 * representation (end would be the day before start), and callers need to know
 * the difference between "no overlap" and "a range covering zero days".
 */
export function intersectRanges(a: DateRange, b: DateRange): DateRange | undefined {
  const left = normalizeRange(a);
  const right = normalizeRange(b);
  const start = Math.max(toEpochDay(left.start), toEpochDay(right.start));
  const end = Math.min(toEpochDay(left.end), toEpochDay(right.end));
  if (start > end) {
    return undefined;
  }
  return { start: fromEpochDay(start), end: fromEpochDay(end) };
}

/**
 * Sorts and coalesces overlapping or adjacent ranges.
 *
 * Adjacent means one range ends the day before the next begins: with inclusive
 * ends, Jan 1-5 and Jan 6-10 are one continuous selection, and showing two chips
 * for it would be wrong. The input array and its dates are not mutated.
 */
export function mergeRanges(list: readonly DateRange[]): DateRange[] {
  const sorted = list
    .map((range) => normalizeRange(range))
    .sort((a, b) => toEpochDay(a.start) - toEpochDay(b.start));
  const merged: DateRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && toEpochDay(range.start) <= toEpochDay(last.end) + 1) {
      if (toEpochDay(range.end) > toEpochDay(last.end)) {
        last.end = { ...range.end };
      }
      continue;
    }
    merged.push({ start: { ...range.start }, end: { ...range.end } });
  }
  return merged;
}

/**
 * Clips a range to `bounds`, or undefined when they do not intersect.
 *
 * Clamping rather than shifting: a selection outside the allowed window should
 * shrink to the visible part, not slide into it.
 */
export function clampRange(range: DateRange, bounds: DateRange): DateRange | undefined {
  return intersectRanges(range, bounds);
}

/** Number of days in the range, endpoints included; at least 1. */
export function rangeLength(range: DateRange): number {
  const normalized = normalizeRange(range);
  return toEpochDay(normalized.end) - toEpochDay(normalized.start) + 1;
}

/** Every day of the range, ascending; capped by eachDay's MAX_RANGE_DAYS. */
export function eachDayInRange(range: DateRange): CivilDate[] {
  const normalized = normalizeRange(range);
  return eachDay(normalized.start, normalized.end);
}
