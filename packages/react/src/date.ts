/** @stable */
// Dates for a React host: Intl formatting, ISO as the fallback, relative time,
// and the locale's field order a date input reads and writes. @bevelo/date owns
// the rules; this layer keeps the ISO-string API a host expects.
import {
  addDays as addCivilDays,
  addMonths as addCivilMonths,
  addYears as addCivilYears,
  dateOrder,
  dayOfWeek,
  daysInMonth,
  differenceInDays,
  endOfMonth as endOfMonthCivil,
  endOfWeek as endOfWeekCivil,
  formatDate as formatCivilDate,
  formatISODate as formatCivilISODate,
  formatRange,
  formatDateInput,
  formatISODateTime,
  formatRelative,
  fromDate,
  generateMonthGrid,
  isSameMonth as isSameMonthCivil,
  isValidDate,
  parseDate as parseDateCivil,
  parseDateInput,
  startOfMonth as startOfMonthCivil,
  startOfWeek as startOfWeekCivil,
  toDate,
  type CivilDate,
  type DateField,
  type FormatDateOptions,
  type ParseDateOptions,
  type Weekday,
} from "@bevelo/date";

export {
  dateOrder,
  formatDateInput,
  formatISODateTime,
  formatRange,
  formatRelative,
  parseDateInput,
};
export type {
  DateField,
  DateFormatStyle,
  DateOrder,
  FormatDateOptions,
  FormatLocaleOptions,
  ParseDateOptions,
} from "@bevelo/date";

/** A calendar date as `YYYY-MM-DD`. */
export type ISODate = string;

export interface DateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export interface DatePattern {
  readonly fields: readonly DateField[];
  readonly separator: string;
  readonly placeholder: string;
  readonly example: string;
}

function civilOf(date: ISODate): CivilDate | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(date);
  if (match === null) {
    return undefined;
  }
  const value = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  return isValidDate(value) ? value : undefined;
}

function requiredCivil(date: ISODate): CivilDate {
  const civil = civilOf(date);
  if (civil === undefined) {
    throw new RangeError("Invalid ISO date: " + date);
  }
  return civil;
}

function weekdayOf(value: number): Weekday {
  if (!Number.isInteger(value) || value < 0 || value > 6) {
    throw new RangeError("A week day must be an integer from 0 to 6, got " + value);
  }
  return value as Weekday;
}

const formatters = /* @__PURE__ */ new Map<string, Intl.DateTimeFormat>();

/** The cached formatter for a locale and options. */
export function dateFormatter(
  locale?: string,
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}

export function formatISODate(date: ISODate): ISODate;
export function formatISODate(date: CivilDate): ISODate;
export function formatISODate(date: ISODate | CivilDate): ISODate {
  return typeof date === "string" ? date : formatCivilISODate(date);
}

export function addDays(date: ISODate, days: number): ISODate {
  return formatISODate(addCivilDays(requiredCivil(date), days));
}

export function addMonths(date: ISODate, months: number): ISODate {
  return formatISODate(addCivilMonths(requiredCivil(date), months));
}

export function addYears(date: ISODate, years: number): ISODate {
  return formatISODate(addCivilYears(requiredCivil(date), years));
}

export function clampDate(
  date: ISODate,
  min?: ISODate | null,
  max?: ISODate | null,
): ISODate {
  if (min !== null && min !== undefined && date < min) {
    return min;
  }
  if (max !== null && max !== undefined && date > max) {
    return max;
  }
  return date;
}

export function dateParts(date: ISODate | null | undefined): DateParts | undefined {
  return date === null || date === undefined ? undefined : civilOf(date);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return differenceInDays(requiredCivil(from), requiredCivil(to));
}

export { daysInMonth };

export function endOfMonth(date: ISODate): ISODate {
  return formatISODate(endOfMonthCivil(requiredCivil(date)));
}

export function endOfWeek(date: ISODate, weekStartsOn = 0): ISODate {
  return formatISODate(endOfWeekCivil(requiredCivil(date), weekdayOf(weekStartsOn)));
}

export function isISODate(value: unknown): value is ISODate {
  return typeof value === "string" && civilOf(value) !== undefined;
}

export function isSameMonth(a: ISODate, b: ISODate): boolean {
  return isSameMonthCivil(requiredCivil(a), requiredCivil(b));
}

export function isoDate(year: number, month: number, day: number): ISODate | undefined {
  const parts = { year, month, day };
  return isValidDate(parts) ? formatISODate(parts) : undefined;
}

export function monthGrid(
  month: ISODate,
  options: { readonly weekStartsOn?: number; readonly fixedWeeks?: boolean } = {},
): ISODate[][] {
  const weekStartsOn = weekdayOf(options.weekStartsOn ?? 0);
  const weeks = generateMonthGrid({
    month: requiredCivil(month),
    weekStartsOn,
    showOutsideDays: true,
  }).map((week) => week.map((cell) => formatCivilISODate(cell.date)));
  if (options.fixedWeeks !== false) {
    while (weeks.length < 6) {
      const previous = weeks.at(-1);
      const last = previous?.at(-1);
      if (last === undefined) {
        break;
      }
      weeks.push(
        Array.from({ length: 7 }, (_, index) =>
          formatCivilISODate(addCivilDays(requiredCivil(last), index + 1)),
        ),
      );
    }
  }
  return weeks;
}

export function monthNames(
  locale?: string,
  width: "long" | "short" | "narrow" = "long",
): string[] {
  const formatter = dateFormatter(locale, { month: width, timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, index) =>
    formatter.format(new Date(Date.UTC(2025, index, 1))),
  );
}

/** The first day of the week, 0 for Sunday to 6 for Saturday, for a locale. */
export function firstDayOfWeek(locale?: string): number {
  try {
    const info = weekInfoOf(new Intl.Locale(locale ?? "en-US"));
    return info?.firstDay ?? 0;
  } catch {
    return 0;
  }
}

interface LocaleWeekInfo {
  readonly firstDay: number;
}

function weekInfoOf(locale: Intl.Locale): LocaleWeekInfo | undefined {
  const candidate: unknown = locale;
  if (typeof candidate !== "object" || candidate === null || !("weekInfo" in candidate)) {
    return undefined;
  }
  const info: unknown = candidate.weekInfo;
  if (typeof info !== "object" || info === null || !("firstDay" in info)) {
    return undefined;
  }
  const firstDay: unknown = info.firstDay;
  return typeof firstDay === "number" ? { firstDay } : undefined;
}

export function formatDate(
  date: ISODate,
  locale?: string,
  options?: Intl.DateTimeFormatOptions,
): string;
export function formatDate(date: CivilDate, options?: FormatDateOptions): string;
export function formatDate(
  date: ISODate | CivilDate,
  localeOrOptions?: string | FormatDateOptions,
  options: Intl.DateTimeFormatOptions = {},
): string {
  if (typeof date === "object") {
    return formatCivilDate(date, (localeOrOptions as FormatDateOptions | undefined) ?? {});
  }
  const civil = civilOf(date);
  if (civil === undefined) {
    return date;
  }
  const locale = typeof localeOrOptions === "string" ? localeOrOptions : undefined;
  return dateFormatter(locale, { dateStyle: "long", ...options, timeZone: "UTC" }).format(
    toDate(civil),
  );
}

export function formatDateRange(
  start: ISODate,
  end: ISODate,
  locale?: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const first = requiredCivil(start);
  const last = requiredCivil(end);
  const formatter = dateFormatter(locale, { dateStyle: "medium", ...options, timeZone: "UTC" });
  try {
    return formatter.formatRange(toDate(first), toDate(last));
  } catch {
    return `${formatISODate(first)} – ${formatISODate(last)}`;
  }
}

export function formatDateToParts(
  date: ISODate,
  locale?: string,
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormatPart[] {
  return dateFormatter(locale, { dateStyle: "long", ...options, timeZone: "UTC" }).formatToParts(
    toDate(requiredCivil(date)),
  );
}

export function parseDate(text: string, locale?: string, options?: { readonly referenceDate?: ISODate }): ISODate | undefined;
export function parseDate(text: string, options?: ParseDateOptions): ISODate | undefined;
export function parseDate(
  text: string,
  localeOrOptions: string | ParseDateOptions = {},
  _options: { readonly referenceDate?: ISODate } = {},
): ISODate | undefined {
  const locale = typeof localeOrOptions === "string" ? localeOrOptions : localeOrOptions.locale;
  const civil = parseDateCivil(text, locale === undefined ? {} : { locale });
  return civil === undefined ? undefined : formatCivilISODate(civil);
}

export function startOfMonth(date: ISODate): ISODate {
  return formatISODate(startOfMonthCivil(requiredCivil(date)));
}

export function startOfWeek(date: ISODate, weekStartsOn = 0): ISODate {
  return formatISODate(startOfWeekCivil(requiredCivil(date), weekdayOf(weekStartsOn)));
}

export function toISODate(
  value: ISODate | Date | DateParts | null | undefined,
): ISODate | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "string") {
    return isISODate(value) ? value : undefined;
  }
  if (value instanceof Date) {
    return formatCivilISODate(fromDate(value).date);
  }
  return isValidDate(value) ? formatISODate(value) : undefined;
}

export function todayDate(timeZone?: string): ISODate {
  return formatCivilISODate(fromDate(new Date(), timeZone).date);
}

export function weekday(date: ISODate): number {
  return dayOfWeek(requiredCivil(date));
}

export function weekdayNames(
  locale?: string,
  width: "long" | "short" | "narrow" | "two-letter" = "short",
  weekStartsOn = 0,
): string[] {
  const formatter = dateFormatter(locale, {
    weekday: width === "two-letter" ? "short" : width,
    timeZone: "UTC",
  });
  const sunday = Date.UTC(2025, 11, 28);
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(sunday + ((index + weekStartsOn) % 7) * 86_400_000)),
  );
}

export function datePattern(locale?: string): DatePattern {
  const tag = locale ?? "en-US";
  const fields = dateOrder(tag);
  const parts = dateFormatter(tag, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  }).formatToParts(new Date(Date.UTC(2026, 11, 31)));
  const separator =
    parts.find(
      (part) => part.type === "literal" && part.value.replace(/[\u200e\u200f\u061c]/gu, "").trim() !== "",
    )?.value.replace(/[\u200e\u200f\u061c]/gu, "").trim() ?? "/";
  const letters: Record<DateField, string> = { year: "YYYY", month: "MM", day: "DD" };
  const placeholder = fields.map((field) => letters[field]).join(separator);
  const example = dateFormatter(tag, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2026, 11, 31)));
  return { fields, separator, placeholder, example };
}
