// Which days a calendar will not let a person choose is a policy, not a
// callback: weekends, holidays, the host's window and "not before today" are the
// four rules every picker re-implements inside its `isDateDisabled`, each with its
// own precedence and none of them testable on its own. Here they are four
// predicates composed into one, and the composition also says *why* a day is
// closed — the reason is what a tooltip, an `aria-description` or a status line
// says, and a bare boolean cannot tell a blocked weekend from a booked-out day.
//
// Precedence is the order a person can check: the window first (a date outside the
// allowed range is outside it whatever weekday it is), then the rules relative to
// the reference day, then the weekend, then the holidays, then the host's own
// rule. First answer wins, so a day that is both a holiday and a Saturday reads as
// a weekend, which is the one the reader can verify against the cell beside it.
//
// A relative rule without a reference day is ignored rather than refused:
// `past: false` with no `today` has nothing to compare against, and the
// alternative is a calendar that cannot render until the host supplies a clock
// reading the component was not going to read either.
//
// The policy closes over data it indexes once — a Set of epoch days for the
// holidays — so a month of cells asks a Set instead of scanning the same list
// forty-two times. A holiday list that came from JSON may hold an impossible
// date; those entries are skipped, because a typo in a holiday list should leave
// that day open rather than make the calendar throw.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { dayOfWeek, toEpochDay } from "@bevelo/date";
import type { Weekday } from "@bevelo/date";
import { compareDays, isDayKey, shiftDays } from "./day";
import type { DayKey, DayWindow } from "./day";

/**
 * Why a day cannot be chosen. The strings are the UI's, not a log's: a host can
 * map them to a tooltip or an `aria-description` without parsing a message.
 * @experimental
 */
export type DisabledReason =
  | "before-min"
  | "after-max"
  | "past"
  | "future"
  | "weekend"
  | "holiday"
  | "custom";

/**
 * Saturday and Sunday: the weekend for the regions CLDR lists most often, as a
 * value to pass to {@link dayPolicy} rather than a rule it assumes. A host in a
 * Friday/Saturday region passes `weekendFor(locale)` from ./locale instead.
 * @experimental
 */
export const DEFAULT_WEEKEND: readonly Weekday[] = [0, 6];

/**
 * Whether a day falls on one of the weekend weekdays.
 * @experimental
 */
export function isWeekend(day: DayKey, weekend: readonly Weekday[] = DEFAULT_WEEKEND): boolean {
  return weekend.includes(dayOfWeek(day));
}

/**
 * Whether a day is named by the holiday list.
 *
 * A linear scan, for a handful of one-off checks; {@link dayPolicy} indexes the
 * same list once and asks a Set, which is what a month of cells needs.
 * @experimental
 */
export function isHoliday(day: DayKey, holidays: readonly DayKey[]): boolean {
  const epoch = toEpochDay(day);
  return holidays.some((holiday) => toEpochDay(holiday) === epoch);
}

/**
 * Whether a day is inside the window. An open end never excludes anything.
 * @experimental
 */
export function withinWindow(day: DayKey, window: DayWindow): boolean {
  const { min, max } = window;
  if (min !== undefined && compareDays(day, min) < 0) {
    return false;
  }
  if (max !== undefined && compareDays(day, max) > 0) {
    return false;
  }
  return true;
}

/**
 * Whether a day is before the reference day.
 *
 * "Today" is neither past nor future, which is what makes both functions say
 * false for it: a picker that treats today as past by a millisecond is a picker
 * that cannot choose today in the afternoon.
 * @experimental
 */
export function isPast(day: DayKey, today: DayKey): boolean {
  return compareDays(day, today) < 0;
}

/**
 * Whether a day is after the reference day.
 * @experimental
 */
export function isFuture(day: DayKey, today: DayKey): boolean {
  return compareDays(day, today) > 0;
}

/**
 * What {@link dayPolicy} may be told.
 * @experimental
 */
export interface DayPolicyOptions {
  /** The allowed window; either end may be open. */
  readonly window?: DayWindow;
  /** The reference day for `past` and `future`; usually the host's today. */
  readonly today?: DayKey;
  /** Whether days before `today` may be chosen. Defaults to true. */
  readonly past?: boolean;
  /** Whether days after `today` may be chosen. Defaults to true. */
  readonly future?: boolean;
  /**
   * Weekdays that are closed. None by default, so a policy closes only what it
   * is told to; pass {@link DEFAULT_WEEKEND} for the Saturday/Sunday weekend.
   */
  readonly weekend?: readonly Weekday[];
  /** Closed days named explicitly, e.g. public holidays. */
  readonly holidays?: readonly DayKey[];
  /** The host's own rule, asked last. */
  readonly isDisabled?: (day: DayKey) => boolean;
}

/**
 * The composed rule: whether a day is closed, and why.
 * @experimental
 */
export interface DayPolicy {
  /** Whether the day cannot be chosen. */
  isDisabled(day: DayKey): boolean;
  /** The first rule that closes the day, or undefined when it is open. */
  reasonFor(day: DayKey): DisabledReason | undefined;
}

/**
 * A policy from its rules.
 *
 * The object rather than a bare function because the reason is half the answer: a
 * cell needs `isDisabled` to decide its state and `reasonFor` to explain it, and
 * a host that has only a boolean writes that explanation a second time (and gets
 * it disagreeing with the first).
 * @experimental
 */
export function dayPolicy(options: DayPolicyOptions = {}): DayPolicy {
  const min = options.window?.min;
  const max = options.window?.max;
  const today = options.today;
  const allowPast = options.past ?? true;
  const allowFuture = options.future ?? true;
  // No default weekend: `dayPolicy({ window })` must not close two days a week
  // the caller never mentioned, and a Friday/Saturday region's calendar would be
  // closed on the days people book. The standard weekend is a value the caller
  // passes, or `weekendFor(locale)` reads from the runtime.
  const weekend = options.weekend ?? [];
  const custom = options.isDisabled;
  const holidays = new Set<number>();
  for (const holiday of options.holidays ?? []) {
    if (isDayKey(holiday)) {
      holidays.add(toEpochDay(holiday));
    }
  }
  const reasonFor = (day: DayKey): DisabledReason | undefined => {
    if (min !== undefined && compareDays(day, min) < 0) {
      return "before-min";
    }
    if (max !== undefined && compareDays(day, max) > 0) {
      return "after-max";
    }
    if (!allowPast && today !== undefined && isPast(day, today)) {
      return "past";
    }
    if (!allowFuture && today !== undefined && isFuture(day, today)) {
      return "future";
    }
    if (weekend.includes(dayOfWeek(day))) {
      return "weekend";
    }
    if (holidays.has(toEpochDay(day))) {
      return "holiday";
    }
    return custom?.(day) === true ? "custom" : undefined;
  };
  return {
    isDisabled: (day) => reasonFor(day) !== undefined,
    reasonFor,
  };
}

/**
 * Where {@link openDayFrom} may look.
 * @experimental
 */
export interface OpenDayOptions {
  /** The last day the search may consider, inclusive; usually the grid's edge. */
  readonly limit?: DayKey;
  /** How many days to try before giving up. Defaults to 366, a year. */
  readonly maxSteps?: number;
}

/**
 * The nearest open day at or after `from` in `direction`, or undefined when
 * there is none before the limit.
 *
 * `from` is included because every caller has already made the first step: a
 * keyboard move lands somewhere and then asks whether the landing is usable, and
 * asking about the day before it is how a skip lands on the day the reader is
 * already on. The search is bounded twice — by `limit`, which is the grid the
 * caller can show, and by `maxSteps`, because a policy that closes more than a
 * year ahead is a policy bug and an unbounded loop is a frozen calendar.
 * @experimental
 */
export function openDayFrom(
  from: DayKey,
  direction: -1 | 1,
  policy: DayPolicy,
  options: OpenDayOptions = {},
): DayKey | undefined {
  const step = direction < 0 ? -1 : 1;
  const limit = options.limit;
  const maxSteps =
    options.maxSteps === undefined || !Number.isFinite(options.maxSteps)
      ? 366
      : Math.max(0, Math.trunc(options.maxSteps));
  let cursor = from;
  for (let count = 0; count <= maxSteps; count += 1) {
    if (
      limit !== undefined &&
      (step < 0 ? compareDays(cursor, limit) < 0 : compareDays(cursor, limit) > 0)
    ) {
      return undefined;
    }
    if (!policy.isDisabled(cursor)) {
      return cursor;
    }
    cursor = shiftDays(cursor, step);
  }
  return undefined;
}