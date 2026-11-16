// What the rest of the kit may import from the date domain. One file, so a
// consumer reads one list and the domain can grow files without an import
// changing. The arithmetic itself stays in @ui-kit/date: this domain adds the
// calendar's policy (weeks, locale), its grid, its ranges and closed days, the
// relative and duration labels a date surface needs, and the one module that
// names a timezone.
//
// The split is deliberate and follows the folder: day, week, grid, range,
// disabled, relative and duration are pure — no element, no clock, no zone — and
// zone is the single file that names one. locale is the single file that reads a
// platform fact (Intl's week data) and it answers with a policy value, so the
// maths never sees a locale.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

export {
  clampDayKey,
  compareDays,
  dayFromId,
  dayId,
  dayOf,
  isDayKey,
  sameDay,
  shiftDays,
  shiftMonths,
} from "./day";
export type { DayKey, DayWindow } from "./day";

export {
  ISO_WEEK,
  MONDAY_WEEK,
  SATURDAY_WEEK,
  SUNDAY_WEEK,
  weekOf,
  weekOneStart,
  weekPolicy,
  weeksInWeekYear,
  weekStartOf,
} from "./week";
export type { WeekNumber, WeekPolicy, WeekPolicyOptions } from "./week";

export { weekendFor, weekPolicyFor } from "./locale";

export { monthGrid, weeksInMonth } from "./grid";
export type { MonthCell, MonthGrid, MonthGridOptions, MonthWeek } from "./grid";

export {
  idsInRange,
  mergeDayRanges,
  monthlyOccurrence,
  normalizeDayRange,
  rangeHas,
  runsOfDays,
} from "./range";
export type { DatedItem, DayRange } from "./range";

export {
  DEFAULT_WEEKEND,
  dayPolicy,
  isFuture,
  isHoliday,
  isPast,
  isWeekend,
  openDayFrom,
  withinWindow,
} from "./disabled";
export type {
  DayPolicy,
  DayPolicyOptions,
  DisabledReason,
  OpenDayOptions,
} from "./disabled";

export { englishRelative, formatRelativeDay, relativeStep } from "./relative";
export type { RelativeDirection, RelativeFormatter, RelativeStep, RelativeUnit } from "./relative";

export { durationParts, formatDuration } from "./duration";
export type {
  DurationOptions,
  DurationParts,
  DurationPartsOptions,
  DurationRounding,
  DurationStyle,
} from "./duration";

export { addDaysKeepingWallClock, dayBoundsIn, dayDifferenceIn, dayKeyIn } from "./zone";
export type { DayBounds } from "./zone";