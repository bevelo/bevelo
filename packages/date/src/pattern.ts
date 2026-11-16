// Locale date order: which field a locale writes first, read from Intl rather
// than from a shipped table, plus the two functions a text input needs in order
// to read and write a date that way.
//
// The order is the whole ambiguity in "01/02/2024": en-US means January 2,
// en-GB means February 1, and no amount of parsing cleverness recovers a guess.
// Intl already carries the answer for every locale, so the package asks it once
// per locale, caches the reply, and derives the separator and the output from
// the same probe. A table of locale-to-order mappings would be wrong the moment
// a locale is added or a user picks an unusual tag.
//
// The probe date is 2001-02-03: three different values, so a field's position
// cannot be inferred from its width or from a coincidence. The formatter is
// pinned to the Gregorian calendar and Latin digits, because a Thai user asking
// for 2024-02-03 must get 2024 and not 2567, and a parser cannot read a year in
// another numbering system back.
//
// @stable — follows semver.

import type { CivilDate } from "./civil";
import { isValidDate } from "./civil";
import { hasIntl, pad } from "./internal";

/** The three fields a numeric date is made of, in the order a locale writes them. */
export type DateField = "year" | "month" | "day";

/** A locale's numeric field order: en-US is month/day/year, ja-JP is year/month/day. */
export type DateOrder = readonly [DateField, DateField, DateField];

/**
 * A locale's numeric date as a skeleton: the field order, the literal text before
 * each field and the literal after the last one. Keeping the literals means the
 * output is Intl's spacing and punctuation, not a guess at it.
 */
interface DateLayout {
  readonly order: DateOrder;
  readonly before: readonly [string, string, string];
  readonly after: string;
}

/** The layout used when Intl is absent or does not answer: ISO 8601, yMd. */
const ISO_ORDER: DateOrder = ["year", "month", "day"];
const ISO_LAYOUT: DateLayout = { order: ISO_ORDER, before: ["", "-", "-"], after: "" };

/** 2001-02-03, chosen so year, month and day are three different values. */
const PROBE = new Date(Date.UTC(2001, 1, 3));

/** A four-digit year, the ISO form that needs no locale to read. */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const layouts = new Map<string, DateLayout>();

/**
 * The order in which a locale writes a numeric date.
 *
 * Derived from `Intl.DateTimeFormat(locale).formatToParts` on a fixed probe
 * date, never from a table: the formatter knows about locales the package has
 * never heard of. Falls back to ISO order (year, month, day) when Intl is
 * unavailable or rejects the tag, because that is the one order a reader cannot
 * misread.
 *
 * @example dateOrder("en-US") // ["month", "day", "year"]
 */
export function dateOrder(locale: string): DateOrder {
  return layoutFor(locale).order;
}

/**
 * Reads a date typed in the locale's own order.
 *
 * Tolerant where a person is tolerant: surrounding whitespace, any run of
 * non-digits as a separator (`-`, `/`, `.`, a space, the right-to-left marks an
 * Arabic formatter inserts), and one- or two-digit month and day. It is not a
 * general date parser: a month name or a time makes the input invalid, because
 * guessing there is how a calendar picks the wrong day.
 *
 * A two-digit year is windowed the way a paper form is: 00-49 is 2000-2049 and
 * 50-99 is 1950-1999. The window is fixed rather than relative to a clock, so
 * the same text parses to the same date in a test, on a server and next year.
 * A four-digit ISO date (`2024-02-03`) is accepted in every locale before the
 * locale order is applied, because it cannot be misread.
 *
 * Returns undefined for anything invalid — an impossible date, a leap day in a
 * non-leap year, too few or too many fields, a one- or three-digit year — and
 * never throws: this runs on every keystroke of a date input.
 */
export function parseDateInput(text: string, locale: string): CivilDate | undefined {
  if (typeof text !== "string") {
    return undefined;
  }
  const value = text.trim();
  if (value === "") {
    return undefined;
  }
  const iso = parseIso(value);
  if (iso !== undefined) {
    return iso;
  }
  // Empty tokens are the leading and trailing literals some locales write
  // (Hungarian and Korean end a date with a full stop) and repeated separators a
  // person types; they are dropped rather than counted as fields.
  const tokens = value.split(/\D+/).filter((token) => token !== "");
  if (tokens.length !== 3) {
    return undefined;
  }
  const layout = layoutFor(locale);
  const fields: Partial<Record<DateField, number>> = {};
  for (const [index, field] of layout.order.entries()) {
    const token = tokens[index] ?? "";
    const number = field === "year" ? parseYearToken(token) : parseDayOrMonth(token);
    if (number === undefined) {
      return undefined;
    }
    fields[field] = number;
  }
  const candidate = { year: fields.year, month: fields.month, day: fields.day };
  return isValidDate(candidate) ? candidate : undefined;
}

/**
 * Writes a date in the locale's own order, zero-padded to the width a date input
 * expects: two digits for month and day, four for the year.
 *
 * The output is the string `parseDateInput` reads back for every year this
 * format can name (0 through 9999), so a controlled input can format state and
 * parse what the user typed with the same pair of functions.
 *
 * Returns undefined for an invalid civil date and for a year outside 0..9999,
 * which the four-digit field cannot express. Falls back to ISO when Intl is
 * unavailable, matching the rest of the package.
 */
export function formatDateInput(date: CivilDate, locale: string): string | undefined {
  if (!isValidDate(date) || date.year < 0 || date.year > 9999) {
    return undefined;
  }
  const { order, before, after } = layoutFor(locale);
  const field = (name: DateField): string =>
    name === "year" ? pad(date.year, 4) : pad(name === "month" ? date.month : date.day, 2);
  return (
    before[0] +
    field(order[0]) +
    before[1] +
    field(order[1]) +
    before[2] +
    field(order[2]) +
    after
  );
}

/** The layout for a locale, probed once and cached; a bad tag caches the ISO fallback. */
function layoutFor(locale: string): DateLayout {
  const cached = layouts.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  let layout = ISO_LAYOUT;
  if (hasIntl()) {
    try {
      const parts = new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        calendar: "gregory",
        numberingSystem: "latn",
        timeZone: "UTC",
      }).formatToParts(PROBE);
      layout = readLayout(parts) ?? ISO_LAYOUT;
    } catch {
      // A malformed BCP 47 tag throws RangeError; a date input must not crash
      // because a preference string is wrong, and ISO is always readable.
      layout = ISO_LAYOUT;
    }
  }
  layouts.set(locale, layout);
  return layout;
}

/** Reads the field order and the literals around them out of a formatter's parts. */
function readLayout(parts: readonly Intl.DateTimeFormatPart[]): DateLayout | undefined {
  const order: DateField[] = [];
  const before: string[] = [];
  let literal = "";
  for (const part of parts) {
    if (part.type === "year" || part.type === "month" || part.type === "day") {
      order.push(part.type);
      before.push(literal);
      literal = "";
    } else {
      literal += part.value;
    }
  }
  // Exactly one year, month and day, or the pattern is not a numeric date; the
  // length check makes the tuple assertions below safe.
  if (order.length !== 3) {
    return undefined;
  }
  return {
    order: order as unknown as DateOrder,
    before: before as unknown as [string, string, string],
    after: literal,
  };
}

/** A four-digit year as written, or a windowed two-digit one. */
function parseYearToken(token: string): number | undefined {
  if (/^\d{4}$/.test(token)) {
    return Number(token);
  }
  if (!/^\d{2}$/.test(token)) {
    return undefined;
  }
  const short = Number(token);
  // The window is fixed rather than relative to a clock, so the same text parses
  // to the same date in a test, on a server and a year from now: 00-49 is the
  // 2000s and 50-99 the 1900s, as a paper form reads it.
  return short <= 49 ? 2000 + short : 1900 + short;
}

/** A month or day as written: one or two digits, no sign, no padding requirement. */
function parseDayOrMonth(token: string): number | undefined {
  return /^\d{1,2}$/.test(token) ? Number(token) : undefined;
}

/** The ISO form, tried first in every locale because it is unambiguous. */
function parseIso(value: string): CivilDate | undefined {
  const match = ISO_DATE.exec(value);
  if (match === null) {
    return undefined;
  }
  const candidate = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return isValidDate(candidate) ? candidate : undefined;
}
