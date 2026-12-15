// Formatting and parsing, with Intl doing the locale work and ISO as the floor.
//
// No hand-written month or weekday tables: an English table is wrong for most
// users, and Intl already ships every locale. The price is that Intl may be
// absent (an old embedded runtime, a stripped build), so every function has a
// documented ISO fallback and never depends on Intl to be correct — only to be
// pretty.
//
// Civil dates have no zone, so they are formatted as a UTC instant; formatting
// them in the host zone would show the previous or next day for users west or
// east of it.
//
// @stable — follows semver.

import { assertValidDate, assertValidDateTime, hasIntl, pad, utcMilliseconds } from "./internal";
import type { CivilDate, CivilDateTime } from "./civil";
import { isValidDate } from "./civil";
import { differenceInDays } from "./arithmetic";
import { normalizeRange } from "./range";
import type { DateRange } from "./range";
// The locale's field order is one decision, so it lives in one place: pattern.ts
// owns the Intl probe, the output format and the tolerant parser a date input
// reads. A second copy here would drift the moment either side changed.
import { dateOrder } from "./pattern";
import type { DateField } from "./pattern";

/** `Intl.DateTimeFormat` date styles: 3/5/24, Mar 5, 2024, March 5, 2024, Tuesday, March 5, 2024. */
export type DateFormatStyle = "short" | "medium" | "long" | "full";

/** Options for `formatDate`. */
export type FormatDateOptions = {
  /** BCP 47 tag. Defaults to "en-US" so output does not change with the host. */
  locale?: string;
  /** Defaults to "medium". */
  style?: DateFormatStyle;
};

/** Options for `formatRange` and `formatRelative`. */
export type FormatLocaleOptions = {
  /** BCP 47 tag. Defaults to "en-US". */
  locale?: string;
};

/** Options for `parseDate`. */
export type ParseDateOptions = {
  /** BCP 47 tag whose numeric field order is used for non-ISO input. Defaults to "en-US". */
  locale?: string;
};

const DEFAULT_LOCALE = "en-US";
const DEFAULT_STYLE: DateFormatStyle = "medium";
const FORMATTER_CACHE_LIMIT = 128;

function cacheSet<K, V>(map: Map<K, V>, key: K, value: V, limit = FORMATTER_CACHE_LIMIT): void {
  if (!map.has(key) && map.size >= limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

const dateFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();

function dateFormatter(locale: string, style: DateFormatStyle): Intl.DateTimeFormat {
  const cacheKey = `${locale}\u0000${style}`;
  const cached = dateFormatters.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: style, timeZone: "UTC" });
  cacheSet(dateFormatters, cacheKey, formatter);
  return formatter;
}

/**
 * Formats a date for display.
 *
 * @example formatDate({ year: 2024, month: 3, day: 5 }, { locale: "en-US", style: "long" }) // "March 5, 2024"
 *
 * Falls back to `formatISODate` when Intl is unavailable or the locale is
 * malformed; a stray locale string should not crash a calendar.
 */
export function formatDate(date: CivilDate, options: FormatDateOptions = {}): string {
  assertValidDate(date);
  if (!hasIntl()) {
    return formatISODate(date);
  }
  const locale = options.locale ?? DEFAULT_LOCALE;
  const style = options.style ?? DEFAULT_STYLE;
  try {
    return dateFormatter(locale, style).format(utcDate(date));
  } catch (error) {
    if (error instanceof RangeError) {
      return formatISODate(date);
    }
    throw error;
  }
}

/** Intl's range formatting uses one shared month/year when it can ("Mar 5 – 8, 2024"). */
interface RangeCapableFormatter {
  format(date: Date): string;
  formatRange?: (start: Date, end: Date) => string;
}

const rangeFormatters = /* @__PURE__ */ new Map<string, RangeCapableFormatter>();

function rangeFormatter(locale: string): RangeCapableFormatter {
  const cached = rangeFormatters.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(locale, {
    dateStyle: DEFAULT_STYLE,
    timeZone: "UTC",
  }) as unknown as RangeCapableFormatter;
  cacheSet(rangeFormatters, locale, formatter);
  return formatter;
}

/**
 * Formats both ends of an inclusive range.
 *
 * The range is normalized first, so a reversed selection still renders in
 * chronological order. Falls back to two ISO dates joined by an en dash when
 * Intl or `formatRange` is missing.
 */
export function formatRange(range: DateRange, options: FormatLocaleOptions = {}): string {
  const normalized = normalizeRange(range);
  const fallback = `${formatISODate(normalized.start)} – ${formatISODate(normalized.end)}`;
  if (!hasIntl()) {
    return fallback;
  }
  const locale = options.locale ?? DEFAULT_LOCALE;
  try {
    const formatter = rangeFormatter(locale);
    const start = utcDate(normalized.start);
    const end = utcDate(normalized.end);
    if (typeof formatter.formatRange === "function") {
      return formatter.formatRange(start, end);
    }
    return `${formatter.format(start)} – ${formatter.format(end)}`;
  } catch (error) {
    if (error instanceof RangeError) {
      return fallback;
    }
    throw error;
  }
}

/** Units `Intl.RelativeTimeFormat` understands that this ladder emits. */
type RelativeUnit = "day" | "week" | "month" | "year";

/**
 * Formats a date relative to `now`.
 *
 * The ladder is deliberate: days under a week, then weeks under a month, then
 * months under a year, then years — so the output stays useful at any distance
 * instead of saying "412 days ago". Rounded with a minimum magnitude of one, so
 * 8 days is "last week" and not "this week". `now` is an argument rather than
 * Date.now() because a relative label must be reproducible in a test.
 *
 * Falls back to the date's ISO form when Intl is unavailable.
 */
const relativeFormatters = /* @__PURE__ */ new Map<string, Intl.RelativeTimeFormat>();

function relativeFormatter(locale: string): Intl.RelativeTimeFormat {
  const cached = relativeFormatters.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  cacheSet(relativeFormatters, locale, formatter);
  return formatter;
}

export function formatRelative(
  date: CivilDate,
  now: CivilDate,
  options: FormatLocaleOptions = {},
): string {
  assertValidDate(date);
  assertValidDate(now);
  if (!hasIntl() || typeof Intl.RelativeTimeFormat !== "function") {
    return formatISODate(date);
  }
  const locale = options.locale ?? DEFAULT_LOCALE;
  const { value, unit } = relativeValue(differenceInDays(now, date));
  try {
    return relativeFormatter(locale).format(value, unit);
  } catch (error) {
    if (error instanceof RangeError) {
      return formatISODate(date);
    }
    throw error;
  }
}

function relativeValue(days: number): { value: number; unit: RelativeUnit } {
  const magnitude = Math.abs(days);
  const sign = days < 0 ? -1 : 1;
  if (magnitude < 7) {
    return { value: days, unit: "day" };
  }
  if (magnitude < 30) {
    return { value: sign * Math.max(1, Math.round(magnitude / 7)), unit: "week" };
  }
  if (magnitude < 365) {
    return { value: sign * Math.max(1, Math.round(magnitude / 30.4375)), unit: "month" };
  }
  return { value: sign * Math.max(1, Math.round(magnitude / 365.25)), unit: "year" };
}

/**
 * Parses a date string, returning undefined instead of throwing.
 *
 * ISO `YYYY-MM-DD` (including expanded years like `+010000-01-01`) is tried
 * first because it is unambiguous. Then the locale's numeric form is tried, in
 * the field order Intl reports for that locale (`dateOrder`, from pattern.ts):
 * "3/5/2024" is March 5 in en-US and "05/03/2024" is March 5 in en-GB. Only
 * four-digit years are accepted, so a 2-digit year can never be silently
 * reinterpreted. A malformed tag falls back to that function's ISO order, the
 * same floor `formatDate` uses, so reading and writing agree.
 *
 * Undefined is the contract rather than an exception: this runs on every
 * keystroke of a date input.
 */
export function parseDate(input: string, options: ParseDateOptions = {}): CivilDate | undefined {
  if (typeof input !== "string") {
    return undefined;
  }
  const value = input.trim();
  if (value === "") {
    return undefined;
  }
  const iso = parseIso(value);
  if (iso !== undefined) {
    return iso;
  }
  if (!hasIntl()) {
    return undefined;
  }
  const order = dateOrder(options.locale ?? DEFAULT_LOCALE);
  if (!/^\d/.test(value) || !/\d$/.test(value)) {
    return undefined;
  }
  const tokens = value.split(/\D+/);
  if (tokens.length !== 3) {
    return undefined;
  }
  const fields: Partial<Record<DateField, number>> = {};
  // The order is a three-tuple, so entries() pairs each field with the token in
  // the same position without an index that the type would have to widen.
  for (const [index, field] of order.entries()) {
    const token = tokens[index];
    if (token === undefined) {
      return undefined;
    }
    if (field === "year" ? !/^\d{4}$/.test(token) : !/^\d{1,2}$/.test(token)) {
      return undefined;
    }
    fields[field] = Number(token);
  }
  const candidate = { year: fields.year, month: fields.month, day: fields.day };
  return isValidDate(candidate) ? candidate : undefined;
}

/**
 * ISO 8601 date, e.g. "2024-03-05".
 *
 * Years outside 0..9999 use the expanded form ("+010000", "-000001") so the
 * string always round-trips through the expanded-year parser.
 */
export function formatISODate(date: CivilDate): string {
  assertValidDate(date);
  return `${isoYear(date.year)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

/**
 * ISO 8601 date-time without a zone suffix, e.g. "2024-03-05T09:07:00.005".
 *
 * No "Z": a civil date-time names a wall clock, not an instant, and appending Z
 * would be a lie about a timezone this type does not have.
 */
export function formatISODateTime(value: CivilDateTime): string {
  assertValidDateTime(value);
  const { time } = value;
  return `${formatISODate(value.date)}T${pad(time.hour, 2)}:${pad(time.minute, 2)}:${pad(time.second, 2)}.${pad(time.millisecond, 3)}`;
}

function isoYear(year: number): string {
  if (year >= 0 && year <= 9999) {
    return pad(year, 4);
  }
  return year < 0 ? `-${pad(-year, 6)}` : `+${pad(year, 6)}`;
}

function parseIso(value: string): CivilDate | undefined {
  const standard = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (standard !== null) {
    return validOrUndefined(Number(standard[1]), Number(standard[2]), Number(standard[3]));
  }
  const expanded = /^([+-]\d{6})-(\d{2})-(\d{2})$/.exec(value);
  if (expanded !== null) {
    return validOrUndefined(Number(expanded[1]), Number(expanded[2]), Number(expanded[3]));
  }
  return undefined;
}

function validOrUndefined(year: number, month: number, day: number): CivilDate | undefined {
  const candidate = { year, month, day };
  return isValidDate(candidate) ? candidate : undefined;
}

function utcDate(date: CivilDate): Date {
  return new Date(
    utcMilliseconds({ date, time: { hour: 0, minute: 0, second: 0, millisecond: 0 } }),
  );
}
