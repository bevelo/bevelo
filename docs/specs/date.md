# @ui-kit/date — specification

Goal: date handling with no timezone accidents, plus the calendars, ranges and
formatting a UI actually needs.

**Different from ui-sdk's date foundation and from most date libraries:** the core is
**integer civil-date arithmetic** (days since epoch, Hinnant's algorithms), so a day
is a day: no DST hour, no local-vs-UTC drift, and every operation is a pure function
on numbers. The JavaScript Date object appears only at the boundary (`fromDate` /
`toDate`). Formatting uses `Intl` (never hand-rolled month names), with an ISO
fallback when `Intl` is unavailable.

## Required modules

### `src/civil.ts`
- `type CivilDate = { year: number; month: number; day: number }` (month 1..12),
  `type CivilTime = { hour: number; minute: number; second: number; millisecond: number }`,
  `type CivilDateTime = { date: CivilDate; time: CivilTime }`.
- `toEpochDay(date): number`, `fromEpochDay(day): CivilDate` (Hinnant; correct for
  pre-1970 and far futures).
- `isValidDate`, `daysInMonth(year, month)`, `isLeapYear`, `dayOfWeek(date): 0..6`
  (Sunday 0), `dayOfYear(date)`.
- `fromDate(javascriptDate, timeZone?)`, `toDate(civil, timeZone?)` — boundary only;
  document the DST policy (an ambiguous local time resolves to the earlier instant,
  a nonexistent one shifts forward by the gap).

### `src/arithmetic.ts`
- `addDays`, `addMonths` (clamps: Jan 31 + 1 month = Feb 28/29), `addYears`,
  `startOfDay`, `startOfMonth`, `endOfMonth`, `startOfWeek(date, weekStartsOn)`,
  `endOfWeek`, `isSameDay`, `isSameMonth`, `compare`, `min`, `max`,
  `eachDay(from, to)` (inclusive, capped and documented), `differenceInDays`.
- All pure and total.

### `src/calendar.ts`
- `generateMonthGrid({ month, weekStartsOn, showOutsideDays }): { date: CivilDate; inMonth: boolean }[][]`
  — 4 to 6 weeks, always 7 columns, deterministic.
- `generateYear(year): { month: number; days: number }[]`.
- ISO week: `isoWeek(date): { year: number; week: number }`, `isoWeeksInYear(year)`.
- `type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6`, `weekdayNames(locale, weekStartsOn)`.

### `src/range.ts`
- `type DateRange = { start: CivilDate; end: CivilDate }` (end inclusive).
- `normalizeRange`, `rangeContains`, `rangesOverlap`, `intersectRanges`,
  `mergeRanges(list)`, `clampRange`, `rangeLength`, `eachDayInRange`.

### `src/format.ts`
- `formatDate(date, { locale, style })`, `formatRange(range, { locale })`,
  `formatRelative(date, now, { locale })` (through `Intl.RelativeTimeFormat`).
- `parseDate(input, { locale }): CivilDate | undefined` — ISO first (YYYY-MM-DD),
  then locale numeric forms; returns undefined rather than throwing.
- `formatISODate`, `formatISODateTime`.
- Everything degrades gracefully when `Intl` is missing (fallback to ISO).

## Tests
civil round-trips (every day 1900..2100 sampled), leap years, DST boundaries,
month-end clamping, grid shapes for every month of several years, ISO weeks against
known values, ranges, formatting with a fixed locale, parsing valid/invalid. At
least 60 assertions across 5 files.
