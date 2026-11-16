// Arithmetic on civil dates.
//
// Every function is pure and total over valid civil dates: no host clock, no
// timezone, no Date. Invalid input is a caller bug and throws RangeError rather
// than silently producing a garbage day, because a date picker that renders
// "2024-02-30" looks correct until the user selects it.
//
// Fractional arguments are rejected for the same reason: silently truncating
// "add 1.5 days" would hide a unit mismatch in the caller's code.
//
// @stable — follows semver.

import { assertValidDateTime, assertWeekday, assertInteger } from "./internal";
import {
  dayOfWeek,
  daysInMonth,
  fromEpochDay,
  isValidDate,
  toEpochDay,
} from "./civil";
import type { CivilDate, CivilDateTime, CivilTime, Weekday } from "./civil";

const MIDNIGHT: CivilTime = { hour: 0, minute: 0, second: 0, millisecond: 0 };

/**
 * Largest day count `eachDay` and `eachDayInRange` will produce.
 *
 * A month or a year of days is a UI question; ten thousand days is already 27
 * years, and anything larger is almost certainly a reversed or corrupted input
 * that would allocate millions of objects. Throwing states the limit instead of
 * silently truncating, which would return a range that looks complete.
 */
export const MAX_RANGE_DAYS = 10_000;

/**
 * Adds a whole number of days.
 *
 * Works by converting to an epoch day, so month lengths, leap years and year
 * boundaries need no special cases.
 */
export function addDays(date: CivilDate, days: number): CivilDate {
  assertInteger(days, "days");
  return fromEpochDay(toEpochDay(date) + days);
}

/**
 * Adds a whole number of months, clamping the day to the target month's length.
 *
 * Jan 31 + 1 month is Feb 28 (Feb 29 in a leap year), not Mar 2: the result is
 * "the same day of the next month, or the last day of that month if it is
 * shorter", which is the behaviour a date picker's stepper needs. Rejected
 * alternative: overflow into the next month (what Date.setMonth does), which
 * makes the stepper walk forward when the user asked for one month.
 */
export function addMonths(date: CivilDate, months: number): CivilDate {
  assertInteger(months, "months");
  if (!isValidDate(date)) {
    throw new RangeError(`Invalid civil date: ${JSON.stringify(date)}`);
  }
  const total = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/**
 * Adds a whole number of years, clamping Feb 29 to Feb 28 in non-leap years.
 *
 * Implemented through addMonths so the clamping rule exists once.
 */
export function addYears(date: CivilDate, years: number): CivilDate {
  assertInteger(years, "years");
  return addMonths(date, years * 12);
}

/**
 * Start of the day.
 *
 * A CivilDate has no time, so the date is returned as a fresh copy. The
 * CivilDateTime overload resets the time to midnight, which is what a calendar
 * needs when it turns a day cell into an instant. Both shapes are supported so
 * a caller holding either type does not have to branch.
 */
export function startOfDay(date: CivilDate): CivilDate;
export function startOfDay(dateTime: CivilDateTime): CivilDateTime;
export function startOfDay(value: CivilDate | CivilDateTime): CivilDate | CivilDateTime {
  if (isCivilDateTimeLike(value)) {
    assertValidDateTime(value);
    return { date: { ...value.date }, time: { ...MIDNIGHT } };
  }
  if (!isValidDate(value)) {
    throw new RangeError(`Invalid civil date: ${JSON.stringify(value)}`);
  }
  return { ...value };
}

/** The first day of the month. */
export function startOfMonth(date: CivilDate): CivilDate {
  if (!isValidDate(date)) {
    throw new RangeError(`Invalid civil date: ${JSON.stringify(date)}`);
  }
  return { year: date.year, month: date.month, day: 1 };
}

/** The last day of the month (28, 29, 30 or 31). */
export function endOfMonth(date: CivilDate): CivilDate {
  if (!isValidDate(date)) {
    throw new RangeError(`Invalid civil date: ${JSON.stringify(date)}`);
  }
  return { year: date.year, month: date.month, day: daysInMonth(date.year, date.month) };
}

/**
 * The first day of the week containing `date`.
 *
 * `weekStartsOn` is an explicit input rather than a locale lookup: the locale
 * decides what a calendar displays, and the caller owns that policy.
 */
export function startOfWeek(date: CivilDate, weekStartsOn: Weekday): CivilDate {
  assertWeekday(weekStartsOn);
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** The last day of the week containing `date` (the day before the next week starts). */
export function endOfWeek(date: CivilDate, weekStartsOn: Weekday): CivilDate {
  return addDays(startOfWeek(date, weekStartsOn), 6);
}

/** True when both dates name the same calendar day. */
export function isSameDay(a: CivilDate, b: CivilDate): boolean {
  return toEpochDay(a) === toEpochDay(b);
}

/** True when both dates are in the same year and month. */
export function isSameMonth(a: CivilDate, b: CivilDate): boolean {
  // toEpochDay validates both operands; without it an invalid date could compare
  // equal to another invalid date by field accident.
  toEpochDay(a);
  toEpochDay(b);
  return a.year === b.year && a.month === b.month;
}

/**
 * Orders two dates: -1 when `a` is earlier, 0 when equal, 1 when later.
 *
 * A comparator rather than a boolean because Array.prototype.sort needs exactly
 * this shape, and callers need the direction.
 */
export function compare(a: CivilDate, b: CivilDate): -1 | 0 | 1 {
  const left = toEpochDay(a);
  const right = toEpochDay(b);
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
}

/**
 * The earliest of the given dates.
 *
 * Accepts either an array (a list already in hand) or the first date plus rest
 * (a list from variables). Ties keep the first occurrence, and an empty list
 * throws: there is no honest "minimum of nothing".
 */
export function min(dates: readonly CivilDate[]): CivilDate;
export function min(first: CivilDate, ...rest: CivilDate[]): CivilDate;
export function min(
  firstOrDates: CivilDate | readonly CivilDate[],
  ...rest: CivilDate[]
): CivilDate {
  const dates = Array.isArray(firstOrDates) ? firstOrDates : [firstOrDates, ...rest];
  return extremum(dates, compare);
}

/** The latest of the given dates; same input shapes and tie rules as `min`. */
export function max(dates: readonly CivilDate[]): CivilDate;
export function max(first: CivilDate, ...rest: CivilDate[]): CivilDate;
export function max(
  firstOrDates: CivilDate | readonly CivilDate[],
  ...rest: CivilDate[]
): CivilDate {
  const dates = Array.isArray(firstOrDates) ? firstOrDates : [firstOrDates, ...rest];
  return extremum(dates, (a, b) => compare(b, a));
}

function extremum(
  dates: readonly CivilDate[],
  order: (a: CivilDate, b: CivilDate) => -1 | 0 | 1,
): CivilDate {
  const first = dates[0];
  if (first === undefined) {
    throw new RangeError("min/max need at least one date");
  }
  let best = first;
  for (const candidate of dates) {
    if (order(candidate, best) < 0) {
      best = candidate;
    }
  }
  return { ...best };
}

/**
 * Every day from `from` to `to`, inclusive, in ascending order.
 *
 * Returns an empty array when `from` is after `to` (a reversed range is an
 * empty selection, not an error) and throws when the span exceeds
 * MAX_RANGE_DAYS so a bad range cannot allocate without bound.
 */
export function eachDay(from: CivilDate, to: CivilDate): CivilDate[] {
  const start = toEpochDay(from);
  const end = toEpochDay(to);
  if (end < start) {
    return [];
  }
  const count = end - start + 1;
  if (count > MAX_RANGE_DAYS) {
    throw new RangeError(`Range of ${count} days exceeds MAX_RANGE_DAYS (${MAX_RANGE_DAYS})`);
  }
  return Array.from({ length: count }, (_, index) => fromEpochDay(start + index));
}

/**
 * Days from `from` to `to`: positive when `to` is later, negative when earlier,
 * zero on the same day.
 *
 * Signed because a UI that says "3 days early" needs the direction; the absolute
 * difference is `Math.abs(differenceInDays(a, b))`.
 */
export function differenceInDays(from: CivilDate, to: CivilDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

function isCivilDateTimeLike(value: CivilDate | CivilDateTime): value is CivilDateTime {
  return typeof (value as CivilDateTime).time === "object" && (value as CivilDateTime).time !== null;
}
