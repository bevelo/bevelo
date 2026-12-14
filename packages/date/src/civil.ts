// Civil dates: three integers, no instant, no zone, no Date.
//
// Every module above this one works on these integers, so "the day after
// 2024-03-09" is exactly one day after it even in a timezone that skips an
// hour that night. The JavaScript Date object appears at the boundary only
// (fromDate / toDate), where the platform timezone database cannot be avoided.
//
// Rejected alternative: store an epoch-millisecond timestamp internally, as
// most date libraries do. Then "add one day" is an 86_400_000ms addition,
// which is wrong across a DST transition, and every field accessor depends on
// the host zone — the two bug classes this package exists to remove.
//
// @stable — follows semver.

import {
  assertInteger,
  assertValidDate,
  assertValidDateTime,
  hasIntl,
  isCivilDate,
  isLeapYearNumber,
  monthLength,
  MS_PER_DAY,
  utcMilliseconds,
} from "./internal";

/** A day in the proleptic Gregorian calendar, with no timezone attached. */
export type CivilDate = {
  /** Astronomical year numbering: 0 is 1 BC, -1 is 2 BC. */
  year: number;
  /** Month, 1 through 12. */
  month: number;
  /** Day of month, 1 through the month's length. */
  day: number;
};

/**
 * A wall-clock time of day, with no zone attached.
 *
 * Seconds are 0..59. Leap seconds are not representable on purpose: a UI
 * calendar never needs 23:59:60, and accepting it would make every operation
 * on this type conditionally 60-safe.
 */
export type CivilTime = {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
};

/** A civil date and a civil time; still no instant and no zone. */
export type CivilDateTime = {
  date: CivilDate;
  time: CivilTime;
};

/**
 * Sunday-first weekday index. Exported from ./civil rather than ./calendar so
 * the arithmetic and calendar modules can share it without a runtime cycle;
 * ./calendar re-exports it for discoverability.
 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const MIDNIGHT: CivilTime = { hour: 0, minute: 0, second: 0, millisecond: 0 };

/**
 * The number of whole days from 1970-01-01 to `date`; negative before the
 * epoch.
 *
 * Howard Hinnant's `days_from_civil`: shift January/February to the end of the
 * previous year so the leap day is the last day of the shifted year, then count
 * whole 400-year eras (146097 days, an exact cycle of the Gregorian calendar).
 * Using Math.floor instead of C++ integer truncation is what makes it work for
 * negative years; a truncating version drifts by one day before year 0.
 *
 * @throws RangeError when `date` is not a valid civil date.
 */
export function toEpochDay(date: CivilDate): number {
  assertValidDate(date);
  let year = date.year;
  const { month, day } = date;
  year -= month <= 2 ? 1 : 0;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const dayOfYearIndex = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYearIndex;
  return era * 146097 + dayOfEra - 719468;
}

/**
 * The inverse of `toEpochDay`.
 *
 * Hinnant's `civil_from_days`. Correct for every day the civil calendar can
 * name, including pre-1970 and far-future dates that a Date object cannot hold.
 *
 * @throws RangeError when `day` is not a safe integer.
 */
export function fromEpochDay(day: number): CivilDate {
  if (!Number.isSafeInteger(day)) {
    throw new RangeError(`Epoch day must be a safe integer, received ${String(day)}`);
  }
  const shifted = day + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) /
      365,
  );
  const year = yearOfEra + era * 400;
  const dayOfYearIndex =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYearIndex + 2) / 153);
  const dayOfMonth = dayOfYearIndex - Math.floor((153 * monthIndex + 2) / 5) + 1;
  const month = monthIndex + (monthIndex < 10 ? 3 : -9);
  return { year: year + (month <= 2 ? 1 : 0), month, day: dayOfMonth };
}

/**
 * Narrows an unknown value to a CivilDate.
 *
 * The guard is the package boundary: a component reading `<input type="date">`
 * or a JSON payload can validate before handing the value to arithmetic.
 */
export function isValidDate(value: unknown): value is CivilDate {
  return isCivilDate(value);
}

/**
 * Number of days in a month.
 *
 * @throws RangeError when `year` is not an integer or `month` is not 1..12.
 */
export function daysInMonth(year: number, month: number): number {
  assertInteger(year, "year");
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`month must be an integer in 1..12, received ${String(month)}`);
  }
  return monthLength(year, month);
}

/**
 * Proleptic Gregorian leap year.
 *
 * @throws RangeError when `year` is not an integer.
 */
export function isLeapYear(year: number): boolean {
  assertInteger(year, "year");
  return isLeapYearNumber(year);
}

/**
 * Weekday of a date, 0 (Sunday) through 6 (Saturday).
 *
 * 1970-01-01 was a Thursday (4), which is the only anchor this needs; adding
 * `% 7` twice keeps the result non-negative for pre-epoch dates.
 */
export function dayOfWeek(date: CivilDate): Weekday {
  const weekday = toEpochDay(date) + 4;
  return (((weekday % 7) + 7) % 7) as Weekday;
}

/** One-based day of the year: January 1 is 1, December 31 is 365 or 366. */
export function dayOfYear(date: CivilDate): number {
  const yearStart = toEpochDay({ year: date.year, month: 1, day: 1 });
  return toEpochDay(date) - yearStart + 1;
}

/**
 * Reads the civil date and time of a JavaScript Date.
 *
 * With no `timeZone`, the host local zone is used (what a date picker in that
 * zone means by "today"). With a zone, Intl is asked for the wall clock in that
 * zone, which is DST-correct and needs no offset bookkeeping.
 *
 * @throws RangeError when the Date is invalid, when the timezone is unknown,
 * or when a timezone is requested in a runtime without Intl.
 */
export function fromDate(date: Date, timeZone?: string): CivilDateTime {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError("fromDate expects a valid Date");
  }
  if (timeZone === undefined) {
    return {
      date: { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() },
      time: {
        hour: date.getHours(),
        minute: date.getMinutes(),
        second: date.getSeconds(),
        millisecond: date.getMilliseconds(),
      },
    };
  }
  return zonedParts(date, timeZone);
}

/**
 * Creates the instant a civil date-time names.
 *
 * With no `timeZone`, this is the host local zone. The platform applies the
 * ECMAScript "compatible" disambiguation: an ambiguous local time (the repeated
 * hour when DST ends) resolves to the earlier instant, and a nonexistent one
 * (the skipped hour when DST starts) shifts forward by the gap. That is exactly
 * the policy this package documents, so the local path delegates instead of
 * re-implementing it.
 *
 * With a `timeZone`, the offset is resolved from the zone database via Intl:
 * candidate instants are derived from the offsets around the target, the ones
 * whose wall clock matches are kept (ambiguous -> earliest), and if none match
 * the time does not exist (nonexistent -> the forward-shifted candidate, per
 * the same policy).
 *
 * @throws RangeError when the civil date-time is invalid or no valid Date can
 * represent it.
 */
export function toDate(civil: CivilDate, timeZone?: string): Date;
export function toDate(civil: CivilDateTime, timeZone?: string): Date;
export function toDate(value: CivilDate | CivilDateTime, timeZone?: string): Date {
  // Presence, not validity, decides which overload was used: an invalid time
  // must reach the assertion below and throw, not be reinterpreted as a date.
  const civil: CivilDateTime =
    "time" in value
      ? (value as CivilDateTime)
      : { date: value as CivilDate, time: { ...MIDNIGHT } };
  assertValidDateTime(civil);
  const instant = timeZone === undefined ? localInstant(civil) : zonedInstant(civil, timeZone);
  if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) {
    throw new RangeError(`Civil date-time cannot be represented as a Date: ${String(value)}`);
  }
  return instant;
}

/** Local-zone construction; setFullYear avoids the constructor's 0..99 -> 19xx mapping. */
function localInstant(civil: CivilDateTime): Date {
  const instant = new Date(0);
  instant.setFullYear(civil.date.year, civil.date.month - 1, civil.date.day);
  instant.setHours(
    civil.time.hour,
    civil.time.minute,
    civil.time.second,
    civil.time.millisecond,
  );
  return instant;
}

const zoneDayOffsets = /* @__PURE__ */ new Map<string, Map<number, number>>();

const isUtcZone = (timeZone: string): boolean => timeZone === "UTC" || timeZone === "Etc/UTC";

function zonedInstant(civil: CivilDateTime, timeZone: string): Date {
  const target = utcMilliseconds(civil);
  if (isUtcZone(timeZone)) return new Date(target);
  const utcDay = Math.floor(target / MS_PER_DAY);
  const cachedOffset = zoneDayOffsets.get(timeZone)?.get(utcDay);
  if (cachedOffset !== undefined) return new Date(target - cachedOffset);

  const offsets = new Set<number>();
  for (const deltaDays of [-2, 0, 2]) {
    offsets.add(offsetAt(target + deltaDays * MS_PER_DAY, timeZone));
  }
  const candidates = [...offsets].map((offset) => target - offset);
  const matching = candidates.filter((candidate) =>
    sameWallClock(zonedParts(new Date(candidate), timeZone), civil),
  );
  // Ambiguous wall clock: the earliest instant is the documented policy.
  // Nonexistent: no candidate matches; the largest (offset before the gap) is
  // the one that lands after the gap, i.e. the forward shift.
  const chosen = matching.length > 0 ? Math.min(...matching) : Math.max(...candidates);

  if (offsets.size === 1 && matching.length === 1) {
    const off = target - chosen;
    const dayStart = utcDay * MS_PER_DAY;
    if (
      offsetAt(dayStart - 2 * MS_PER_DAY, timeZone) === off &&
      offsetAt(dayStart, timeZone) === off &&
      offsetAt(dayStart + 3 * MS_PER_DAY, timeZone) === off
    ) {
      let map = zoneDayOffsets.get(timeZone);
      if (!map) zoneDayOffsets.set(timeZone, (map = new Map()));
      else if (map.size >= 128) map.delete(map.keys().next().value!);
      map.set(utcDay, off);
    }
  }
  return new Date(chosen);
}

/** Milliseconds the zone is ahead of UTC at that instant. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = zonedParts(new Date(instant), timeZone);
  const wallClockAsUtc = utcMilliseconds({ date: parts.date, time: { ...parts.time, millisecond: 0 } });
  return wallClockAsUtc - Math.floor(instant / 1000) * 1000;
}

function sameWallClock(a: CivilDateTime, b: CivilDateTime): boolean {
  return (
    a.date.year === b.date.year &&
    a.date.month === b.date.month &&
    a.date.day === b.date.day &&
    a.time.hour === b.time.hour &&
    a.time.minute === b.time.minute &&
    a.time.second === b.time.second &&
    a.time.millisecond === b.time.millisecond
  );
}

/**
 * The formatter is cached per zone because formatToParts is the only DST-correct
 * way to read a wall clock, and constructing the formatter is the expensive part
 * of that call. The locale is pinned to Gregorian/Latin digits so the parsed
 * values are numbers regardless of the host locale.
 */
const zoneFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = zoneFormatters.get(timeZone);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    era: "short",
  });
  zoneFormatters.set(timeZone, formatter);
  return formatter;
}

/** The wall clock in a zone, as civil parts. */
function zonedParts(date: Date, timeZone: string): CivilDateTime {
  if (!hasIntl()) {
    throw new RangeError("Time zone conversion requires Intl.DateTimeFormat");
  }
  if (isUtcZone(timeZone)) {
    return {
      date: { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() },
      time: {
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
        second: date.getUTCSeconds(),
        millisecond: date.getUTCMilliseconds(),
      },
    };
  }
  const parts = zoneFormatter(timeZone).formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let isBc = false;
  let seenMask = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    switch (part.type) {
      case "year":
        year = Number(part.value);
        seenMask |= 1;
        break;
      case "month":
        month = Number(part.value);
        seenMask |= 2;
        break;
      case "day":
        day = Number(part.value);
        seenMask |= 4;
        break;
      case "hour":
        hour = Number(part.value);
        seenMask |= 8;
        break;
      case "minute":
        minute = Number(part.value);
        seenMask |= 16;
        break;
      case "second":
        second = Number(part.value);
        seenMask |= 32;
        break;
      case "era":
        isBc = part.value.startsWith("B");
        break;
    }
  }
  if (seenMask !== 63) {
    throw new RangeError(`Intl did not report the parts of a date in ${timeZone}`);
  }
  return {
    date: {
      // Astronomical year numbering has a year 0; ICU's BC era does not.
      year: isBc ? 1 - year : year,
      month,
      day,
    },
    time: {
      hour,
      minute,
      second,
      millisecond: date.getMilliseconds(),
    },
  };
}
