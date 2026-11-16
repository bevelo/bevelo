// Shared validation and numeric helpers for the date modules.
//
// This module is not exported from ./index.ts. The public surface has
// `isValidDate`, which is the guard a boundary (a DOM input, a JSON payload)
// needs; the assertion helpers here exist so every module validates its input
// the same way instead of each re-deriving leap years.
//
// The type imports from ./civil are erased at runtime (verbatimModuleSyntax
// keeps them `import type`), so civil.ts can import these helpers without a
// runtime cycle.
//
// @stable — follows semver.

import type { CivilDate, CivilDateTime, CivilTime } from "./civil";

/** A day in milliseconds. Only the Date boundary and formatting need it. */
export const MS_PER_DAY = 86_400_000;

/** Proleptic Gregorian leap rule, valid for negative years too. */
export function isLeapYearNumber(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Length of a month; the caller has already checked that month is 1..12. */
export function monthLength(year: number, month: number): number {
  if (month === 2) {
    return isLeapYearNumber(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

/**
 * The guard behind `isValidDate`. It takes `unknown` so a caller can sit on a
 * boundary where the value is not typed yet.
 */
export function isCivilDate(value: unknown): value is CivilDate {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { year?: unknown; month?: unknown; day?: unknown };
  const { year, month, day } = candidate;
  if (typeof year !== "number" || typeof month !== "number" || typeof day !== "number") {
    return false;
  }
  if (!Number.isSafeInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12) {
    return false;
  }
  return day >= 1 && day <= monthLength(year, month);
}

/** Shorthand for the common case: the caller already has a CivilDate. */
export function assertValidDate(value: unknown): asserts value is CivilDate {
  if (!isCivilDate(value)) {
    throw new RangeError(`Invalid civil date: ${describe(value)}`);
  }
}

/** A time of day is four integers; leap seconds (60) are deliberately invalid. */
export function isCivilTime(value: unknown): value is CivilTime {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as {
    hour?: unknown;
    minute?: unknown;
    second?: unknown;
    millisecond?: unknown;
  };
  const { hour, minute, second, millisecond } = candidate;
  if (
    typeof hour !== "number" ||
    typeof minute !== "number" ||
    typeof second !== "number" ||
    typeof millisecond !== "number"
  ) {
    return false;
  }
  return (
    Number.isInteger(hour) &&
    hour >= 0 &&
    hour <= 23 &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute <= 59 &&
    Number.isInteger(second) &&
    second >= 0 &&
    second <= 59 &&
    Number.isInteger(millisecond) &&
    millisecond >= 0 &&
    millisecond <= 999
  );
}

/** A civil date-time is a valid date plus a valid time; both halves are checked. */
export function isCivilDateTime(value: unknown): value is CivilDateTime {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { date?: unknown; time?: unknown };
  return isCivilDate(candidate.date) && isCivilTime(candidate.time);
}

export function assertValidDateTime(value: unknown): asserts value is CivilDateTime {
  if (!isCivilDateTime(value)) {
    throw new RangeError(`Invalid civil date-time: ${describe(value)}`);
  }
}

/** Integers only. Rounding is not done here: a fractional day is a caller bug. */
export function assertInteger(value: number, name: string): void {
  if (!Number.isInteger(value)) {
    throw new RangeError(`${name} must be an integer, received ${String(value)}`);
  }
}

/** Weekday indexes are 0 (Sunday) through 6 (Saturday). */
export function assertWeekday(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 6) {
    throw new RangeError(`weekStartsOn must be 0..6, received ${String(value)}`);
  }
}

/** True when this runtime can format dates; the format module degrades without it. */
export function hasIntl(): boolean {
  return typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function";
}

/**
 * Milliseconds since the epoch of a civil date-time read as if it were UTC.
 *
 * Date.UTC maps years 0..99 to 1900..1999, so the fields are applied to an
 * existing epoch date with `setUTCFullYear` instead of being passed to the
 * constructor. This is the primitive both the Intl conversion and the ISO
 * formatter build on.
 */
export function utcMilliseconds(value: CivilDateTime): number {
  const date = new Date(0);
  date.setUTCFullYear(value.date.year, value.date.month - 1, value.date.day);
  date.setUTCHours(value.time.hour, value.time.minute, value.time.second, value.time.millisecond);
  return date.getTime();
}

/** Left-pads a non-negative integer; ISO formatting uses widths 2, 3 and 4. */
export function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function describe(value: unknown): string {
  if (typeof value === "object" && value !== null) {
    try {
      return JSON.stringify(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }
  return String(value);
}
