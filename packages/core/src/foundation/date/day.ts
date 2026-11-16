// The day key is the calendar's unit: a year, a month and a day with no time
// and no zone. It is @ui-kit/date's CivilDate under the name a calendar uses,
// not a second type with the same fields — a structural twin would need a
// converter at every boundary and would give two answers to "are these the same
// day", and the bug it ships is an equality that holds for the package's dates
// and not for a grid's cells.
//
// What this module adds to the package's arithmetic is the calendar's boundary
// behaviour. `dayOf` is total where the package throws: its input is unvalidated
// (a typed field, a URL, a JSON payload) and "no such day" is a value a picker
// renders as invalid, not an exception it renders around. Once a value is a
// DayKey the functions here may assume it, and the package's strictness is what
// validated it.
//
// Identity is the ISO string, and it is strict: `dayFromId` reads
// `YYYY-MM-DD` and nothing else, because an id is data (`data-date`, a render
// key, a stored selection) that has to round-trip, not user input that may be
// lenient. The package's `parseDate` is deliberately the other thing, and
// importing it here would make "3/5/2024" a key.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { addDays, addMonths, compare, formatISODate, isValidDate } from "@ui-kit/date";
import type { CivilDate } from "@ui-kit/date";

/**
 * A local calendar date: the day a calendar cell, a selection and a range are
 * made of. No time, no zone, no instant, so "the next day" cannot be an 86,400
 * second addition and cannot land in the wrong month.
 * @experimental
 */
export type DayKey = CivilDate;

/**
 * Narrows an unvalidated value to a day.
 *
 * The guard is the boundary: a value read from JSON, a URL or a date input is
 * checked once here, and everything downstream may treat a DayKey as real.
 * @experimental
 */
export function isDayKey(value: unknown): value is DayKey {
  return isValidDate(value);
}

/**
 * A day from its three fields, or undefined when there is no such day.
 *
 * Total on purpose: `dayOf(2024, 2, 30)` is undefined rather than a thrown
 * RangeError, because the caller is usually turning text a person typed into a
 * date, and "that is not a date" is a renderable state. The package's
 * `isValidDate` is the same rule, called rather than restated.
 * @experimental
 */
export function dayOf(year: number, month: number, day: number): DayKey | undefined {
  const candidate = { year, month, day };
  return isValidDate(candidate) ? candidate : undefined;
}

/**
 * The day's stable id: its ISO form, e.g. "2024-03-05".
 *
 * ISO rather than a stamp, a month index or a `Date` because it is the one
 * spelling that is both the DOM's (`<input type="date">`, `data-date`) and
 * sortable as a string for the four-digit years a UI renders. Years outside
 * 0..9999 use the expanded form the package already emits — which round-trips
 * but does not sort as a string, and is the case {@link compareDays} exists for.
 * @experimental
 */
export function dayId(day: DayKey): string {
  return formatISODate(day);
}

/**
 * The day an id names, or undefined when it names none.
 *
 * Two patterns, not a parser: four-digit years and expanded years, each with two
 * digits for the month and the day. Anything else — a locale order, a trailing
 * time, a two-digit year — is not an id this module wrote, and guessing which
 * date "05/03" means is how a calendar silently shows the wrong month.
 * @experimental
 */
export function dayFromId(id: string): DayKey | undefined {
  const standard = /^(\d{4})-(\d{2})-(\d{2})$/.exec(id);
  if (standard !== null) {
    // A missing group is undefined, and Number(undefined) is NaN, which dayOf
    // rejects; the alternative is a guard per group that the regex never needs.
    return dayOf(Number(standard[1]), Number(standard[2]), Number(standard[3]));
  }
  const expanded = /^([+-]\d{6})-(\d{2})-(\d{2})$/.exec(id);
  if (expanded !== null) {
    return dayOf(Number(expanded[1]), Number(expanded[2]), Number(expanded[3]));
  }
  return undefined;
}

/**
 * Orders two days: -1 earlier, 0 the same, 1 later.
 *
 * The package's comparator, named for this domain. Counting year, then month,
 * then day by hand would be the same answer for valid dates and a second place
 * for negative years to be got wrong.
 * @experimental
 */
export function compareDays(a: DayKey, b: DayKey): -1 | 0 | 1 {
  return compare(a, b);
}

/**
 * Whether two days name the same calendar day.
 *
 * Structural equality would be true for what a caller happens to hold and false
 * for a day rebuilt through arithmetic; an epoch comparison is the question.
 * @experimental
 */
export function sameDay(a: DayKey, b: DayKey): boolean {
  return compare(a, b) === 0;
}

/**
 * A window of allowed days; either end may be open.
 * @experimental
 */
export interface DayWindow {
  readonly min?: DayKey;
  readonly max?: DayKey;
}

/**
 * `day` moved onto the nearest bound when it is outside them.
 *
 * A clamped copy of the bound is returned rather than the bound itself, so a
 * caller that stores the result cannot mutate the host's date through it. With a
 * reversed window (min after max) the min rule wins: it is the end a stepper
 * starts from, and a reversed window is a caller's mistake the calendar should
 * not compound by choosing the other end.
 * @experimental
 */
export function clampDayKey(day: DayKey, window: DayWindow): DayKey {
  const { min, max } = window;
  if (min !== undefined && compare(day, min) < 0) {
    return { ...min };
  }
  if (max !== undefined && compare(day, max) > 0) {
    return { ...max };
  }
  return day;
}

/**
 * A whole number of steps: fractions truncate toward zero, non-finite counts
 * count as zero.
 *
 * Rejected alternative: delegate to the package and let it throw on a fractional
 * or NaN count, as its own arithmetic does. That is right for arithmetic, which
 * is called by code that computes; a step is also reached from a key handler and
 * from a measured page size, where one bad number would throw from a keydown and
 * leave a grid with no answer. Moving nowhere is visible; a dead calendar is not.
 */
function stepsOf(count: number): number {
  return Number.isFinite(count) ? Math.trunc(count) : 0;
}

/**
 * The day `days` later, or earlier when negative.
 *
 * The result is a calendar day, not an instant, so "tomorrow" is tomorrow at the
 * same wall clock even on the day a timezone skips an hour: the epoch distance
 * between two local midnights is 23 or 25 hours twice a year, and the day key
 * never sees it. A count of zero returns a copy, so the result is never the
 * caller's object.
 * @experimental
 */
export function shiftDays(day: DayKey, days: number): DayKey {
  const steps = stepsOf(days);
  return steps === 0 ? { ...day } : addDays(day, steps);
}

/**
 * The day `months` later, clamping the day of month to the target month's
 * length: January 31 plus one month is February 28 (29 in a leap year), never
 * March 2.
 *
 * Clamping is the package's documented rule, called rather than restated; a
 * stepper that overflowed would move two months when the person asked for one.
 * @experimental
 */
export function shiftMonths(day: DayKey, months: number): DayKey {
  const steps = stepsOf(months);
  return steps === 0 ? { ...day } : addMonths(day, steps);
}