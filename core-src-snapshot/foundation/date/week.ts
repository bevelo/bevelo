// A week is a policy, not a fact: which column comes first (Sunday, Monday or
// Saturday), and how many days of the year week 1 must contain — `minimalDays`,
// 4 for ISO-8601 and 1 for most locale conventions. The date package answers the
// ISO question with the Thursday rule and has no answer for a Sunday-start
// week's numbers, which is exactly what a month grid with a week column prints.
//
// So the rule is stated once, in terms of the policy: week 1 is the week
// containing day `minimalDays` of January, the week-year is the year of the day
// that decides it (the week's start plus `7 - minimalDays`), and a week's number
// is the whole weeks between its start and week 1's start. ISO falls out at
// (Monday, 4) — the week containing January 4 — and a US Sunday week at
// (Sunday, 1), the week containing January 1. Rejected alternative: keep the
// package's ISO formula and derive locale weeks from it. A Sunday year's week 1
// can start anywhere in the last week of December, so there is no single offset
// from the ISO one: late December would be numbered from the wrong year and
// every boundary case would need its own correction.
//
// A policy literal is data a host can build (`weekStartsOn` arrives as a number
// a caller can get wrong), so every reader normalises it: a first day outside
// 0..6 wraps, and a `minimalDays` that is fractional, negative or missing means
// 1. A week 0 or a NaN column would be worse than a policy nobody asked for.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { addDays, startOfWeek, toEpochDay } from "@ui-kit/date";
import type { Weekday } from "@ui-kit/date";
import type { DayKey } from "./day";

/**
 * How a week is laid out and numbered: which weekday is the first column, and
 * how many of the year's days week 1 must contain.
 * @experimental
 */
export interface WeekPolicy {
  /** First column, 0 (Sunday) through 6 (Saturday). */
  readonly firstDay: Weekday;
  /** Days of the new year a week needs to be week 1: 4 for ISO, 1 for a locale. */
  readonly minimalDays: number;
}

/**
 * ISO-8601: Monday first, week 1 is the week containing January 4.
 * @experimental
 */
export const ISO_WEEK: WeekPolicy = { firstDay: 1, minimalDays: 4 };

/** Sunday first with the locale numbering rule: week 1 contains January 1. */
export const SUNDAY_WEEK: WeekPolicy = { firstDay: 0, minimalDays: 1 };

/** Monday first, locale numbering — the shape a Monday-start calendar shows. */
export const MONDAY_WEEK: WeekPolicy = { firstDay: 1, minimalDays: 1 };

/** Saturday first, locale numbering, for the regions whose week starts there. */
export const SATURDAY_WEEK: WeekPolicy = { firstDay: 6, minimalDays: 1 };

/**
 * Input for {@link weekPolicy}: the first column, and optionally the week-1 rule.
 * @experimental
 */
export interface WeekPolicyOptions {
  /** First column, 0 (Sunday) through 6 (Saturday); any number wraps. */
  readonly firstDay: number;
  /** Days of the new year week 1 must contain; defaults to 1, the locale rule. */
  readonly minimalDays?: number;
}

/** A weekday index from any number, wrapping into 0..6; NaN means Sunday. */
function weekdayOf(value: number): Weekday {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return (((Math.trunc(value) % 7) + 7) % 7) as Weekday;
}

/** The week-1 rule as 1..7; anything unrepresentable means 1, the safe default. */
function minimalDaysOf(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 1;
  }
  return Math.min(7, Math.max(1, Math.trunc(value)));
}

/**
 * A policy from its parts, normalised.
 *
 * The one constructor, so a policy built by a host and a preset declared here
 * are the same value shape; the presets are what a caller that has no locale
 * picks from.
 * @experimental
 */
export function weekPolicy(options: WeekPolicyOptions): WeekPolicy {
  return { firstDay: weekdayOf(options.firstDay), minimalDays: minimalDaysOf(options.minimalDays) };
}

/**
 * The first day of the week `day` falls in, under the policy.
 *
 * A real day, not a column index: the grid needs a date to walk from, and a
 * caller comparing a week's start against a bound needs a day too.
 * @experimental
 */
export function weekStartOf(day: DayKey, policy: WeekPolicy): DayKey {
  return startOfWeek(day, policy.firstDay);
}

/**
 * The first day of week 1 of `year`.
 *
 * Week 1 is the week containing day `minimalDays` of January, so this is the
 * start of the week around January 4 for ISO and around January 1 for a locale
 * policy. For a locale policy it can be a day of the previous December, which is
 * what makes "the week of December 30th is week 1" true.
 * @experimental
 */
export function weekOneStart(year: number, policy: WeekPolicy): DayKey {
  const anchor = { year, month: 1, day: minimalDaysOf(policy.minimalDays) };
  return startOfWeek(anchor, policy.firstDay);
}

/**
 * How many weeks the week-year has: 52 or 53 for ISO, and 52 or 53 for a locale
 * policy too — a year has 53 weeks when its week 1 starts a day early enough.
 *
 * Counted from the two week-1 starts rather than from a rule about Thursdays, so
 * it is the same formula for every policy.
 * @experimental
 */
export function weeksInWeekYear(year: number, policy: WeekPolicy): number {
  const start = toEpochDay(weekOneStart(year, policy));
  const next = toEpochDay(weekOneStart(year + 1, policy));
  return Math.round((next - start) / 7);
}

/**
 * A week number and the year it belongs to.
 * @experimental
 */
export interface WeekNumber {
  /** The week-year, which can differ from the civil year at both ends of it. */
  readonly year: number;
  /** Week of that year, 1 through {@link weeksInWeekYear}. */
  readonly week: number;
}

/**
 * The week `day` belongs to.
 *
 * The week-year comes from the day that decides it, and that day is
 * `7 - minimalDays` after the week's start: the first day of the run of at least
 * `minimalDays` days the week must have in its year. For ISO that is the
 * Thursday, which is why December 31st can be week 1 of the next year and
 * January 1st week 53 of the previous one. For a locale policy with one required
 * day it is the week's last day, which is what puts the week of December 31st
 * 2023 in week 1 of 2024 instead of week 53 of 2023 — the US convention, and the
 * one a Sunday calendar's week column has to print. Counting the week's start's
 * own year gives the ISO answer for ISO and the wrong one everywhere else.
 * @experimental
 */
export function weekOf(day: DayKey, policy: WeekPolicy): WeekNumber {
  const start = weekStartOf(day, policy);
  const anchor = addDays(start, 7 - minimalDaysOf(policy.minimalDays));
  const year = anchor.year;
  const week = Math.floor((toEpochDay(start) - toEpochDay(weekOneStart(year, policy))) / 7) + 1;
  return { year, week };
}