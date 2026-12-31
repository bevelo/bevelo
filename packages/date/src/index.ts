// Public surface of @bevelo/date.
//
// Six modules: civil (integers and Date conversion), arithmetic (relative
// days/months/years), calendar (grids and ISO weeks), range (inclusive spans)
// and format (Intl, with ISO as the fallback). Nothing here touches the DOM,
// the host clock or a random source; a calendar component supplies `now`, the
// locale and the week start. pattern (locale field order for date inputs) and
// timezone (IANA zone conversions) are re-exported here and also published as
// subpaths, and so is words (dates inside a sentence, English and Chinese).
//
// Stability: every module in this package is @stable and follows semver.

export {
  dayOfWeek,
  dayOfYear,
  daysInMonth,
  fromDate,
  fromEpochDay,
  isLeapYear,
  isValidDate,
  toDate,
  toEpochDay,
} from "./civil";
export type { CivilDate, CivilDateTime, CivilTime, Weekday } from "./civil";

export {
  MAX_RANGE_DAYS,
  addDays,
  addMonths,
  addYears,
  compare,
  differenceInDays,
  eachDay,
  endOfMonth,
  endOfWeek,
  isSameDay,
  isSameMonth,
  max,
  min,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "./arithmetic";

export { generateMonthGrid, generateYear, isoWeek, isoWeeksInYear, weekdayNames } from "./calendar";
export type { IsoWeek, MonthGridCell, MonthGridOptions, YearMonth } from "./calendar";

export {
  clampRange,
  eachDayInRange,
  intersectRanges,
  mergeRanges,
  normalizeRange,
  rangeContains,
  rangeLength,
  rangesOverlap,
} from "./range";
export type { DateRange } from "./range";

export {
  formatDate,
  formatISODate,
  formatISODateTime,
  formatRange,
  formatRelative,
  parseDate,
} from "./format";
export type {
  DateFormatStyle,
  FormatDateOptions,
  FormatLocaleOptions,
  ParseDateOptions,
} from "./format";

// date.locale-order: which field a locale writes first, read from Intl rather
// than shipped as a table, with the parse/format pair a date input needs to read
// and write that order.
export { dateOrder, datePlaceholder, formatDateInput, parseDateInput, parseTypedDate } from "./pattern";
export type { DateField, DateOrder, ParseTypedDateOptions } from "./pattern";

// Time-zone arithmetic: Intl carries the tz database, so this owns the contract
// without shipping data. `startOfDay` is exported as `startOfDayInZone` because
// ./arithmetic already owns the civil-date name.
export {
  civilInZone,
  dayLength,
  formatInZone,
  instantFor,
  offsetAt,
  startOfDay as startOfDayInZone,
  zoneIds,
  zonedParts,
} from "./timezone";
export type { ZonedParts, ZoneTime } from "./timezone";

// date.words: when something is, read from a line of prose rather than from a
// field that holds only a date.
export { readDateWords } from "./words";
export type { DateWords, DateWordsSpan, ReadDateWordsOptions, RepeatWords } from "./words";
