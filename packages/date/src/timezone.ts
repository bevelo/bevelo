// Time-zone conversions over the runtime's own IANA data.
//
// The package owns time-zone arithmetic narrowly. Every JavaScript runtime
// already carries the tz database inside Intl.DateTimeFormat, so the contract is
// satisfied without shipping data and without a dependency: the wall clock in a zone is read from Intl, and offsets
// and day lengths are derived from it.
//
// Rejected alternative: bundle a copy of the IANA database, or adapt Temporal or
// a tz package. That would duplicate data the host already has, need its own
// update cadence, and add the first runtime dependency to a package that has
// none. The cost of this choice is that only the zones the runtime ships can be
// named, which `zoneIds` reports honestly instead of pretending otherwise.
//
// The two hard cases use the policy date.civil already documents and tests: a
// wall clock that does not exist (spring-forward gap) maps to the instant the
// clock jumped to, and one that occurs twice (fall-back) maps to the earlier
// instant. `instantFor` delegates to `toDate` so that policy has one
// implementation rather than two that can drift apart.
//
// Nothing here reads the host zone or the host clock: every function takes the
// zone and the instant as arguments, which is what makes the DST edges testable.
//
// @stable — follows semver.

import { addDays } from "./arithmetic";
import { fromDate, toDate } from "./civil";
import type { CivilDate } from "./civil";
import { assertInteger, assertValidDate, hasIntl, utcMilliseconds } from "./internal";

/** The wall-clock fields of an instant in a zone, to the second. */
export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/** A wall-clock time of day a date picker can name: whole hours and minutes. */
export type ZoneTime = {
  hour: number;
  minute: number;
};

/** Largest magnitude a JavaScript Date (and therefore Intl) can represent. */
const MAX_INSTANT = 8_640_000_000_000_000;

const MIDNIGHT: ZoneTime = { hour: 0, minute: 0 };

/** The default `formatInZone` shape: a readable date and a short time. */
const DEFAULT_FORMAT: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

/**
 * Zones already accepted by the runtime.
 *
 * Validation costs one formatter construction, which is the expensive half of
 * Intl; a calendar asks about the same one or two zones thousands of times, so
 * positive answers are memoized. Negative answers are not cached: a miss is a
 * programming error, not a hot path.
 */
const knownZones = /* @__PURE__ */ new Set<string>();

/**
 * Rejects anything that is not a representation a Date can hold.
 *
 * The check is here rather than left to Intl because Intl's response to a
 * non-finite instant is a bare RangeError from formatToParts, which does not
 * name the argument the caller got wrong.
 */
function assertInstant(instant: number): void {
  if (typeof instant !== "number" || !Number.isFinite(instant) || Math.abs(instant) > MAX_INSTANT) {
    throw new RangeError(
      "Instant must be a time value within the Date range, received " + String(instant),
    );
  }
}

/**
 * Rejects zones the runtime does not know.
 *
 * The zone name is validated once per distinct string, so an invalid zone in a
 * render loop throws the same clear RangeError without rebuilding formatters.
 * Any identifier the runtime accepts is accepted here, including IANA aliases
 * (Asia/Calcutta) and, on runtimes that implement it, a UTC offset string.
 */
function assertZone(zone: string): void {
  if (typeof zone !== "string" || zone.length === 0) {
    throw new RangeError("Time zone must be a non-empty IANA zone name, received " + String(zone));
  }
  if (knownZones.has(zone)) {
    return;
  }
  if (!hasIntl()) {
    throw new RangeError("Time zone conversion requires Intl.DateTimeFormat");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    throw new RangeError("Unknown time zone: " + JSON.stringify(zone));
  }
  knownZones.add(zone);
}

function assertWallTime(time: ZoneTime): void {
  assertInteger(time.hour, "hour");
  if (time.hour < 0 || time.hour > 23) {
    throw new RangeError("hour must be an integer in 0..23, received " + String(time.hour));
  }
  assertInteger(time.minute, "minute");
  if (time.minute < 0 || time.minute > 59) {
    throw new RangeError("minute must be an integer in 0..59, received " + String(time.minute));
  }
}

/**
 * The UTC offset of a zone at an instant, in minutes.
 *
 * Computed by asking Intl for the wall clock and subtracting it from the instant:
 * no offset table, no transition list. The offset is positive east of Greenwich,
 * so Asia/Kolkata returns 330 and America/New_York returns -300 in January.
 *
 * Whole minutes are the norm, but the result is not rounded: historical
 * local-mean-time offsets (before standard time was adopted) include seconds, and
 * a function that silently rounded them would be wrong for a century of dates.
 * Fractions of a second in the instant are ignored, because the wall clock is
 * read to the second.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 */
export function offsetAt(instant: number, zone: string): number {
  assertInstant(instant);
  assertZone(zone);
  if (zone === "UTC" || zone === "Etc/UTC") return 0;
  // zonedParts re-validates both arguments; the zone check is a Set hit, and the
  // reuse keeps one wall-clock reader in the package.
  const parts = zonedParts(instant, zone);
  const wallClock = utcMilliseconds({
    date: { year: parts.year, month: parts.month, day: parts.day },
    time: { hour: parts.hour, minute: parts.minute, second: parts.second, millisecond: 0 },
  });
  // The wall clock is whole seconds; floor to the same second boundary the
  // formatter reported, so a negative or fractional instant cannot leak into the
  // subtraction as a fractional minute.
  return (wallClock - Math.floor(instant / 1000) * 1000) / 60_000;
}

/**
 * The wall-clock fields of an instant in a zone.
 *
 * Seconds are reported; milliseconds are not, because a calendar never renders
 * them and CivilTime is the only place this package keeps a millisecond field.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 */
export function zonedParts(instant: number, zone: string): ZonedParts {
  assertInstant(instant);
  assertZone(zone);
  // fromDate already owns the Intl wall-clock read (and the BC-era handling);
  // duplicating its formatToParts call here would be a second place for the
  // hour-24 and era edge cases to be got wrong.
  const { date, time } = fromDate(new Date(instant), zone);
  return {
    year: date.year,
    month: date.month,
    day: date.day,
    hour: time.hour,
    minute: time.minute,
    second: time.second,
  };
}

/**
 * The civil date in a zone at an instant.
 *
 * This is the answer to "which day is it there?" - the question a calendar
 * header, a "today" button or a reminder schedule asks, and the one a UTC-only
 * answer gets wrong for half the world for part of every day.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 */
export function civilInZone(instant: number, zone: string): CivilDate {
  assertInstant(instant);
  assertZone(zone);
  const { date } = fromDate(new Date(instant), zone);
  return { year: date.year, month: date.month, day: date.day };
}

/**
 * The instant a wall clock in a zone names.
 *
 * With no time, this is the start of that civil day in that zone. Both DST
 * disambiguations are the package policy, documented on `toDate` and
 * implemented once there:
 *
 * - a nonexistent wall clock (the skipped hour when the clocks spring forward)
 *   maps to the instant the clock jumped to, so 2024-03-10 02:30 in New York is
 *   the instant whose local clock reads 03:30;
 * - an ambiguous wall clock (the repeated hour when they fall back) maps to the
 *   earlier instant, so 2024-11-03 01:30 in New York is the still-daylight one.
 *
 * @throws RangeError when the civil date or the wall time is invalid, or the
 * zone is unknown.
 */
export function instantFor(civil: CivilDate, zone: string, time?: ZoneTime): number {
  assertZone(zone);
  const wall = time ?? MIDNIGHT;
  assertWallTime(wall);
  assertValidDate(civil);
  return toDate(
    {
      date: { year: civil.year, month: civil.month, day: civil.day },
      time: { hour: wall.hour, minute: wall.minute, second: 0, millisecond: 0 },
    },
    zone,
  ).getTime();
}

/**
 * The first instant of the civil day an instant falls in.
 *
 * Normally local midnight, but a zone can start its day inside a DST gap (Chile
 * and Lebanon have both moved the clocks at 00:00), and then the first instant
 * of the day is the moment the clock jumped to - 01:00 local, not a nonexistent
 * 00:00. That follows from `instantFor`'s gap policy rather than being a
 * special case here.
 *
 * ./arithmetic also exports a startOfDay, for civil dates, so a barrel that re-exports both has to alias one of them.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 */
export function startOfDay(instant: number, zone: string): number {
  assertInstant(instant);
  assertZone(zone);
  return instantFor(civilInZone(instant, zone), zone);
}

/**
 * Hours from the start of the civil day an instant falls in to the start of the
 * next one: 24 normally, 23 when the clocks spring forward, 25 when they fall
 * back.
 *
 * Derived from startOfDay on both days rather than from a DST flag, so a zone
 * that shifts by half an hour reports 23.5 or 24.5 and one that shifts by two
 * hours reports 22 or 26. Anything that hardcoded 23/24/25 would silently
 * misreport those zones; Lord Howe Island is the known half-hour case.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 */
export function dayLength(instant: number, zone: string): number {
  assertInstant(instant);
  assertZone(zone);
  const today = civilInZone(instant, zone);
  const tomorrow = addDays(today, 1);
  return (instantFor(tomorrow, zone) - instantFor(today, zone)) / 3_600_000;
}

/**
 * Formats an instant in a zone, delegating to Intl.DateTimeFormat.
 *
 * The formatter is built per call on purpose: Intl caches locale data itself, and
 * a caller formatting a column of dates should hold its own formatter (formatDate
 * in ./format is the package's cached path). The `zone` argument wins over an
 * explicit `timeZone` in `options`, so there is exactly one place the zone is
 * decided.
 *
 * `locale` is optional and defaults to the runtime locale, as Intl does; the
 * tests pass it explicitly so they do not depend on the host.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown, and
 * TypeError from Intl for an invalid combination of options (dateStyle plus
 * individual fields, for example) - that is Intl's documented contract.
 */
const formattersCache = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();

export function formatInZone(
  instant: number,
  zone: string,
  options?: Intl.DateTimeFormatOptions,
  locale?: string,
): string {
  assertInstant(instant);
  assertZone(zone);
  const optKey = options === undefined ? "" : JSON.stringify(options);
  const key = `${locale ?? ""}\0${zone}\0${optKey}`;
  let formatter = formattersCache.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, { ...(options ?? DEFAULT_FORMAT), timeZone: zone });
    if (formattersCache.size >= 128) formattersCache.delete(formattersCache.keys().next().value!);
    formattersCache.set(key, formatter);
  }
  return formatter.format(new Date(instant));
}

/**
 * The zone identifiers this runtime knows, from Intl.supportedValuesOf("timeZone").
 *
 * Returns an empty list when the runtime has no supportedValuesOf (older engines
 * and minimal Intl builds), because there is no honest partial answer: guessing a
 * list would make a zone picker offer zones the runtime cannot convert. The list
 * is the runtime's, so it omits aliases and "UTC" even though Intl accepts them;
 * callers that need "UTC" in a picker should add it themselves.
 *
 * Not cached: the runtime's list is small and fixed, while a cache would hide a
 * test or a restricted runtime that removes supportedValuesOf.
 */
export function zoneIds(): readonly string[] {
  if (!hasIntl()) {
    return [];
  }
  // Reflect keeps this compiling on TypeScript lib targets that predate
  // supportedValuesOf (ES2022), and it reads the live global, so a runtime
  // without the method simply falls through to the empty list.
  const supportedValuesOf: unknown = Reflect.get(Intl, "supportedValuesOf");
  if (typeof supportedValuesOf !== "function") {
    return [];
  }
  const list = (supportedValuesOf as (key: string) => unknown).call(Intl, "timeZone");
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
}
