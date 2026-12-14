// Selection on top of the calendar: what a day press does in single, range and
// multiple mode, which days carry range marks, and the labels a multi-month
// view shows.
//
// The calendar primitive reports a pressed day and nothing else. Every adapter
// turns that press into a value through these helpers, so a range refused for
// crossing a blocked day is refused the same way in every framework, and a
// value reaches `onChange` in one shape: ISO text for a day, an ISO list for
// multiple and range mode.
//
// Internal module: not a public subpath.

import {
  addDays,
  addMonths,
  compare,
  dateOrder,
  dayOfWeek,
  formatISODate,
  generateMonthGrid,
  parseDate,
  startOfMonth,
} from "@bevelo/date";
import type { CivilDate, Weekday } from "@bevelo/date";

/** How a calendar holds its value: one day, a start/end pair, or a set of days. */
export type CalendarMode = "single" | "range" | "multiple";

/**
 * A rule that matches days: one day (ISO text or a civil date), a predicate, or
 * an object with `from`/`to` (inclusive), `before`/`after` (exclusive) or
 * `weekday` (0 is Sunday).
 */
export type DateMatcher =
  | CivilDate
  | string
  | ((date: CivilDate) => boolean)
  | {
      readonly from?: CivilDate | string | undefined;
      readonly to?: CivilDate | string | undefined;
      readonly before?: CivilDate | string | undefined;
      readonly after?: CivilDate | string | undefined;
      readonly weekday?: readonly number[] | undefined;
    };

/** A calendar value as a host may write it, in any mode. */
export type CalendarValueInput =
  | CivilDate
  | string
  | null
  | readonly (CivilDate | string)[]
  | { readonly start?: CivilDate | string | undefined; readonly end?: CivilDate | string | undefined }
  | undefined;

/** ISO date text or a civil date as a civil date; `YYYY-MM` is the month's first day. */
export function toCivilDate(input: CivilDate | string | null | undefined): CivilDate | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "string") return input;
  const parsed = parseDate(input);
  if (parsed) return parsed;
  if (/^\d{4}-\d{2}$/u.test(input)) {
    const [year, month] = input.split("-").map(Number);
    return year && month ? { year, month, day: 1 } : undefined;
  }
  return undefined;
}

type DateRule = Exclude<DateMatcher, CivilDate | string | ((date: CivilDate) => boolean)>;

/** Whether a day matches a matcher, or any matcher of a list. */
export function matchesDate(
  date: CivilDate,
  matcher: DateMatcher | readonly DateMatcher[] | undefined,
): boolean {
  if (matcher === undefined) return false;
  if (Array.isArray(matcher)) {
    return (matcher as readonly DateMatcher[]).some((entry) => matchesDate(date, entry));
  }
  if (typeof matcher === "function") return (matcher as (day: CivilDate) => boolean)(date);
  if (typeof matcher === "string") {
    const target = toCivilDate(matcher);
    return target !== undefined && compare(date, target) === 0;
  }
  if (typeof matcher !== "object" || matcher === null) return false;
  if ("year" in matcher) return compare(date, matcher as CivilDate) === 0;
  const rule = matcher as DateRule;
  if (rule.weekday !== undefined) return rule.weekday.includes(dayOfWeek(date));
  const before = toCivilDate(rule.before);
  if (before !== undefined && compare(date, before) < 0) return true;
  const after = toCivilDate(rule.after);
  if (after !== undefined && compare(date, after) > 0) return true;
  if (rule.from !== undefined || rule.to !== undefined) {
    const from = toCivilDate(rule.from);
    const to = toCivilDate(rule.to);
    return (
      (from === undefined || compare(date, from) >= 0) && (to === undefined || compare(date, to) <= 0)
    );
  }
  return false;
}

/** Whether any day from `start` to `end` (either order, inclusive) is blocked. */
export function rangeHasBlockedDay(
  start: CivilDate,
  end: CivilDate,
  blocked: (date: CivilDate) => boolean,
): boolean {
  const [from, to] = compare(start, end) <= 0 ? [start, end] : [end, start];
  let cursor = from;
  for (let guard = 0; compare(cursor, to) <= 0 && guard < 4000; guard += 1) {
    if (blocked(cursor)) return true;
    cursor = addDays(cursor, 1);
  }
  return false;
}

/** A calendar value read for rendering: the selected ISO days and the range ends. */
export interface CalendarSelection {
  readonly selected: ReadonlySet<string>;
  /** The range's first day as ISO text; range mode only. */
  readonly start?: string | undefined;
  /** The range's last day as ISO text; range mode only, once the range closes. */
  readonly end?: string | undefined;
  /** The first selected day: the month an uncontrolled calendar opens on. */
  readonly primary?: CivilDate | undefined;
}

function rangeSelection(start: CivilDate | undefined, end: CivilDate | undefined): CalendarSelection {
  let startIso = start ? formatISODate(start) : undefined;
  let endIso = end ? formatISODate(end) : undefined;
  if (startIso && endIso && startIso > endIso) [startIso, endIso] = [endIso, startIso];
  const selected = new Set<string>();
  if (startIso) selected.add(startIso);
  if (endIso) selected.add(endIso);
  return { selected, start: startIso, end: endIso, primary: start ?? end };
}

/** Reads any accepted value shape as a selection in the given mode. */
export function calendarSelection(value: CalendarValueInput, mode: CalendarMode): CalendarSelection {
  if (value === undefined || value === null) return { selected: new Set() };
  if (Array.isArray(value)) {
    const list = value as readonly (CivilDate | string)[];
    if (mode === "range") return rangeSelection(toCivilDate(list[0]), toCivilDate(list[1]));
    const selected = new Set<string>();
    let primary: CivilDate | undefined;
    for (const item of list) {
      const date = toCivilDate(item);
      if (date === undefined) continue;
      selected.add(formatISODate(date));
      primary ??= date;
    }
    return { selected, primary };
  }
  if (typeof value === "string" || "year" in value) {
    const date = toCivilDate(value as CivilDate | string);
    if (date === undefined) return { selected: new Set() };
    const iso = formatISODate(date);
    return { selected: new Set([iso]), start: mode === "range" ? iso : undefined, primary: date };
  }
  const pair = value as { start?: CivilDate | string; end?: CivilDate | string };
  return rangeSelection(toCivilDate(pair.start), toCivilDate(pair.end));
}

/** The rules a day press is checked against. */
export interface CalendarSelectRules {
  readonly mode: CalendarMode;
  /** Single mode: pressing the selected day clears it. */
  readonly deselectable?: boolean | undefined;
  /** Lets an unavailable day be chosen and a range span one. */
  readonly allowUnavailable?: boolean | undefined;
  /** Range mode: the fewest days a range may span, both ends counted. */
  readonly minDays?: number | undefined;
  /** Range mode: the most days a range may span, both ends counted. */
  readonly maxDays?: number | undefined;
  readonly isUnavailable?: ((date: CivilDate) => boolean) | undefined;
  /** Disabled days (bounds and the host's predicate); a range never spans one. */
  readonly isDisabled?: ((date: CivilDate) => boolean) | undefined;
}

/** The value a day press produces. */
export type CalendarSelectValue = string | readonly string[] | undefined;

/**
 * The value a day press produces, or `undefined` when the press is refused.
 *
 * Single mode yields the ISO day, or `undefined` when a deselectable press clears
 * it. Multiple mode yields the toggled ISO list. Range mode yields `[start]`
 * while the range is open and `[start, end]` once it closes. A range that would
 * span a blocked day restarts at the pressed day; one outside
 * `minDays`/`maxDays` is refused.
 */
export function selectCalendarDay(
  selection: CalendarSelection,
  date: CivilDate,
  rules: CalendarSelectRules,
): { readonly value: CalendarSelectValue } | undefined {
  const allow = rules.allowUnavailable === true;
  if (!allow && rules.isUnavailable?.(date) === true) return undefined;
  const iso = formatISODate(date);
  if (rules.mode === "multiple") {
    const has = selection.selected.has(iso);
    return {
      value: has ? [...selection.selected].filter((day) => day !== iso) : [...selection.selected, iso],
    };
  }
  if (rules.mode === "single") {
    return { value: rules.deselectable === true && selection.selected.has(iso) ? undefined : iso };
  }
  const start = selection.start;
  if (start === undefined || selection.end !== undefined) return { value: [iso] };
  const [first, last] = iso < start ? [iso, start] : [start, iso];
  const firstDate = parseDate(first);
  const lastDate = parseDate(last);
  if (firstDate === undefined || lastDate === undefined) return { value: [iso] };
  const blocked = (day: CivilDate): boolean =>
    rules.isDisabled?.(day) === true || (!allow && rules.isUnavailable?.(day) === true);
  if (rangeHasBlockedDay(firstDate, lastDate, blocked)) return { value: [iso] };
  const days = Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
  if (rules.minDays !== undefined && days < rules.minDays) return undefined;
  if (rules.maxDays !== undefined && days > rules.maxDays) return undefined;
  return { value: [first, last] };
}

/** How one day cell is marked for a selection. */
export interface CalendarDayMarks {
  readonly selected: boolean;
  readonly rangeStart: boolean;
  readonly rangeMiddle: boolean;
  readonly rangeEnd: boolean;
}

/**
 * The marks one day carries. In range mode with only a start chosen, `hovered`
 * (the ISO day under the pointer or focus) previews the range's end.
 */
export function calendarDayMarks(
  iso: string,
  selection: CalendarSelection,
  mode: CalendarMode,
  hovered?: string | undefined,
): CalendarDayMarks {
  if (mode !== "range") {
    return { selected: selection.selected.has(iso), rangeStart: false, rangeMiddle: false, rangeEnd: false };
  }
  let start = selection.start;
  let end = selection.end;
  if (start !== undefined && end === undefined && hovered !== undefined) {
    [start, end] = hovered < start ? [hovered, start] : [start, hovered];
  }
  const rangeStart = start !== undefined && iso === start;
  const rangeEnd = end !== undefined && iso === end;
  const rangeMiddle = start !== undefined && end !== undefined && iso > start && iso < end;
  return {
    selected: selection.selected.has(iso) || rangeStart || rangeEnd || rangeMiddle,
    rangeStart,
    rangeMiddle,
    rangeEnd,
  };
}

const monthYearFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();

function monthYearFormatter(locale: string, month: "long" | "short" | "numeric"): Intl.DateTimeFormat {
  const key = `${locale}|${month}`;
  let formatter = monthYearFormatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, { month, year: "numeric", timeZone: "UTC" });
    monthYearFormatters.set(key, formatter);
  }
  return formatter;
}

function utcDate(date: CivilDate): Date {
  return new Date(Date.UTC(date.year, date.month - 1, date.day));
}

/** The heading of `months` consecutive months from `month`, e.g. "Oct 2026 – Nov 2026". */
export function calendarHeadingText(
  month: CivilDate,
  months: number,
  locale: string,
  monthFormat: "long" | "short" | "numeric" = "long",
): string {
  const formatter = monthYearFormatter(locale, monthFormat);
  const first = formatter.format(utcDate(startOfMonth(month)));
  if (months <= 1) return first;
  return `${first} – ${formatter.format(utcDate(startOfMonth(addMonths(month, months - 1))))}`;
}

/** One weekday column header. */
export interface CalendarWeekdayLabel {
  /** 0 is Sunday. */
  readonly weekday: number;
  /** The name in the requested width. */
  readonly label: string;
  /** The full name, for `abbr[title]`. */
  readonly name: string;
  readonly weekend: boolean;
}

const weekdayFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();
const weekdayEntriesCache = /* @__PURE__ */ new Map<string, readonly { readonly label: string; readonly name: string }[]>();
const longDateFormatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();
// 2024-01-07 is a Sunday.
const WEEKDAY_DATES = Array.from({ length: 7 }, (_, weekday) => new Date(Date.UTC(2024, 0, 7 + weekday)));

function weekdayFormatter(locale: string, format: "narrow" | "short" | "long"): Intl.DateTimeFormat {
  const key = `${locale}|${format}`;
  let formatter = weekdayFormatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, { weekday: format, timeZone: "UTC" });
    weekdayFormatters.set(key, formatter);
  }
  return formatter;
}

function weekdayEntriesFor(
  locale: string,
  format: "narrow" | "short" | "long",
): readonly { readonly label: string; readonly name: string }[] {
  const key = `${locale}|${format}`;
  let entries = weekdayEntriesCache.get(key);
  if (entries === undefined) {
    const named = weekdayFormatter(locale, format);
    const full = weekdayFormatter(locale, "long");
    entries = WEEKDAY_DATES.map((date) => ({
      label: named.format(date),
      name: full.format(date),
    }));
    weekdayEntriesCache.set(key, entries);
  }
  return entries;
}

/** The seven weekday headers from `weekStartsOn`, in the locale's words. */
export function calendarWeekdayLabels(
  locale: string,
  weekStartsOn: number,
  format: "narrow" | "short" | "long" = "short",
): readonly CalendarWeekdayLabel[] {
  const entries = weekdayEntriesFor(locale, format);
  const first = (((Math.trunc(weekStartsOn) || 0) % 7) + 7) % 7;
  return Array.from({ length: 7 }, (_, index) => {
    const weekday = (first + index) % 7;
    const entry = entries[weekday]!;
    return {
      weekday,
      label: entry.label,
      name: entry.name,
      weekend: weekday === 0 || weekday === 6,
    };
  });
}

/** One cell of a month's weeks. */
export interface CalendarWeekCell {
  readonly date: CivilDate;
  readonly iso: string;
  readonly inMonth: boolean;
}

/** The week rows of any month, padded to six rows when `fixedWeeks` is on. */
export function calendarMonthWeeks(
  month: CivilDate,
  weekStartsOn: number,
  fixedWeeks = false,
): readonly (readonly CalendarWeekCell[])[] {
  const first = ((((Math.trunc(weekStartsOn) || 0) % 7) + 7) % 7) as Weekday;
  const rows: CalendarWeekCell[][] = generateMonthGrid({
    month: startOfMonth(month),
    weekStartsOn: first,
    showOutsideDays: true,
  }).map((week) =>
    week.map((cell) => ({ date: cell.date, iso: formatISODate(cell.date), inMonth: cell.inMonth })),
  );
  while (fixedWeeks && rows.length > 0 && rows.length < 6) {
    const previous = rows[rows.length - 1]!;
    rows.push(
      previous.map((cell) => {
        const date = addDays(cell.date, 7);
        return { date, iso: formatISODate(date), inMonth: false };
      }),
    );
  }
  return rows;
}

/** Whether the previous and next buttons of a `months`-wide view may step. */
export function calendarStepBounds(options: {
  readonly month: CivilDate;
  readonly months?: number | undefined;
  readonly min?: CivilDate | undefined;
  readonly max?: CivilDate | undefined;
  readonly disabled?: boolean | undefined;
}): { readonly backward: boolean; readonly forward: boolean } {
  if (options.disabled === true) return { backward: false, forward: false };
  const shown = startOfMonth(options.month);
  const span = Math.max(1, options.months ?? 1);
  return {
    backward:
      options.min === undefined || compare(addMonths(shown, -1), startOfMonth(options.min)) >= 0,
    forward:
      options.max === undefined || compare(addMonths(shown, span), startOfMonth(options.max)) <= 0,
  };
}

/** A month as `YYYY-MM` text, the shape a string-mode calendar reports. */
export function calendarMonthText(month: CivilDate): string {
  return `${String(month.year).padStart(4, "0")}-${String(month.month).padStart(2, "0")}`;
}

/** The field placeholder for a locale's date order: "MM/DD/YYYY" for en-US. */
export function datePlaceholder(locale: string): string {
  return dateOrder(locale)
    .map((part) => (part === "month" ? "MM" : part === "day" ? "DD" : "YYYY"))
    .join("/");
}

/** A day spelled out for a hint: "Friday, October 16, 2026". */
export function longDateText(date: CivilDate, locale: string): string {
  let formatter = longDateFormatters.get(locale);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    longDateFormatters.set(locale, formatter);
  }
  return formatter.format(utcDate(date));
}
