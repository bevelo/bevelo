// Calendar-shaped data: month grids, year summaries and ISO weeks.
//
// The output is plain data so a component can render it and a test can assert it
// without a DOM. Weeks are aligned to the caller's weekStartsOn; the package
// never reads the host locale for that, because a calendar's first column is a
// product decision, not an operating-system one.
//
// @stable — follows semver.

import { assertValidDate, assertWeekday } from "./internal";
import { dayOfWeek, dayOfYear, daysInMonth, fromEpochDay, isLeapYear, toEpochDay } from "./civil";
import type { CivilDate, Weekday } from "./civil";
import { endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "./arithmetic";

export type { Weekday } from "./civil";

/** One cell of a month grid. */
export type MonthGridCell = {
  date: CivilDate;
  /** False for a day that belongs to the previous or next month. */
  inMonth: boolean;
};

/** Input for `generateMonthGrid`; defaults are declared once, below. */
export type MonthGridOptions = {
  /** Any day in the month to generate; the day itself is ignored. */
  month: CivilDate;
  /** First column of the grid. Defaults to Sunday, the 0..6 index's own order. */
  weekStartsOn?: Weekday;
  /** Whether leading/trailing days of adjacent months are included. Defaults to true. */
  showOutsideDays?: boolean;
};

/** One entry of `generateYear`. */
export type YearMonth = {
  /** Month, 1..12. */
  month: number;
  /** Number of days in that month of that year. */
  days: number;
};

/** An ISO-8601 week: weeks start Monday, week 1 is the week containing Jan 4. */
export type IsoWeek = {
  /** ISO week-numbering year, which can differ from the civil year. */
  year: number;
  /** Week number, 1..53. */
  week: number;
};

const MONTH_GRID_DEFAULTS = {
  weekStartsOn: 0 as Weekday,
  showOutsideDays: true,
} as const;

/**
 * Builds the weeks of a month grid.
 *
 * Always 4 to 6 rows and deterministic for the same inputs. With the default
 * `showOutsideDays: true` every row has seven cells; every cell carries a
 * complete CivilDate so a renderer never has to deal with a null or invent a
 * placeholder.
 *
 * When `showOutsideDays` is false, cells of adjacent months are removed from
 * the first and last rows, which can therefore be shorter than seven. This is a
 * deliberate deviation from the seven-column shape: the cell type has no null,
 * so leaving a hole would mean fabricating a date for it, and repacking the days
 * would move Feb 1 out of its weekday column. Callers that need a fixed column
 * count (the common case, and the default) keep outside days and use
 * `inMonth` to blank them.
 */
export function generateMonthGrid(options: MonthGridOptions): MonthGridCell[][] {
  const { month } = options;
  assertValidDate(month);
  const weekStartsOn = options.weekStartsOn ?? MONTH_GRID_DEFAULTS.weekStartsOn;
  const showOutsideDays = options.showOutsideDays ?? MONTH_GRID_DEFAULTS.showOutsideDays;
  assertWeekday(weekStartsOn);

  const first = startOfWeek(startOfMonth(month), weekStartsOn);
  const last = endOfWeek(endOfMonth(month), weekStartsOn);
  const start = toEpochDay(first);
  const end = toEpochDay(last);

  const cells: MonthGridCell[] = [];
  for (let day = start; day <= end; day += 1) {
    const date = fromEpochDay(day);
    cells.push({ date, inMonth: date.year === month.year && date.month === month.month });
  }
  const weeks: MonthGridCell[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    const week = cells.slice(index, index + 7);
    // Clipping removes cells, never shifts them: Feb 1 has to stay in the same
    // weekday column, so the row is filtered rather than repacked.
    weeks.push(showOutsideDays ? week : week.filter((cell) => cell.inMonth));
  }
  return weeks;
}

/**
 * The twelve months of a year with their lengths.
 *
 * A year view only needs names (from Intl, in the view) and lengths (here); it
 * does not need 365 dates, so this returns the small summary.
 */
export function generateYear(year: number): YearMonth[] {
  const months: YearMonth[] = [];
  for (let month = 1; month <= 12; month += 1) {
    months.push({ month, days: daysInMonth(year, month) });
  }
  return months;
}

/**
 * The ISO-8601 week number of a date.
 *
 * ISO weeks start Monday and week 1 is the week containing January 4, which
 * means late December can belong to the next year's week 1 and early January to
 * the previous year's last week. Computed from the ordinal day and the ISO
 * weekday rather than by counting Thursdays, which is equivalent and shorter.
 */
export function isoWeek(date: CivilDate): IsoWeek {
  assertValidDate(date);
  const sunday = dayOfWeek(date);
  const weekday = sunday === 0 ? 7 : sunday;
  const ordinal = dayOfYear(date);
  const week = Math.floor((ordinal - weekday + 10) / 7);
  if (week < 1) {
    const previousYear = date.year - 1;
    return { year: previousYear, week: isoWeeksInYear(previousYear) };
  }
  if (week > isoWeeksInYear(date.year)) {
    return { year: date.year + 1, week: 1 };
  }
  return { year: date.year, week };
}

/**
 * Number of ISO weeks in a year: 53 when January 1 is a Thursday, or a Wednesday
 * in a leap year; 52 otherwise.
 *
 * Anchored on January 1 rather than on December 31 so the rule fits in one
 * expression: a year has 53 ISO weeks exactly when it has a Thursday in its
 * final week, which happens when Jan 1 is Thu (or Wed in a leap year).
 */
export function isoWeeksInYear(year: number): number {
  const januaryFirst = dayOfWeek({ year, month: 1, day: 1 });
  const isoJanuaryFirst = januaryFirst === 0 ? 7 : januaryFirst;
  return isoJanuaryFirst === 4 || (isLeapYear(year) && isoJanuaryFirst === 3) ? 53 : 52;
}

const SUNDAY_OFFSETS = [0, 1, 2, 3, 4, 5, 6] as const;
const SUNDAY_DATES: readonly Date[] = SUNDAY_OFFSETS.map((offset) => new Date(Date.UTC(2021, 0, 3 + offset)));
const WEEKDAY_CACHE_LIMIT = 64;
const weekdayCache = /* @__PURE__ */ new Map<string, readonly string[]>();

const ENGLISH_WEEKDAYS: readonly string[] = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];

function cachedWeekdaysFor(locale: string): readonly string[] {
  const cached = weekdayCache.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
    try {
      const formatter = new Intl.DateTimeFormat(locale, {
        weekday: "short",
        timeZone: "UTC",
      });
      const resolved = SUNDAY_DATES.map((probe) => formatter.format(probe));
      if (weekdayCache.size >= WEEKDAY_CACHE_LIMIT) {
        const oldest = weekdayCache.keys().next().value;
        if (oldest !== undefined) weekdayCache.delete(oldest);
      }
      weekdayCache.set(locale, resolved);
      return resolved;
    } catch {
      return ENGLISH_WEEKDAYS;
    }
  }
  return ENGLISH_WEEKDAYS;
}

/**
 * Short weekday names in a locale, ordered from `weekStartsOn`.
 *
 * Intl supplies the names (never a hand-rolled table: that is wrong for most
 * locales). When Intl is unavailable or the locale is malformed, the English
 * three-letter names are returned so a calendar still renders instead of
 * throwing over a locale string.
 */
export function weekdayNames(locale: string, weekStartsOn: Weekday): string[] {
  assertWeekday(weekStartsOn);
  const base = cachedWeekdaysFor(locale);
  return SUNDAY_OFFSETS.map((offset) => {
    const name = base[(weekStartsOn + offset) % 7];
    return name ?? "";
  });
}
