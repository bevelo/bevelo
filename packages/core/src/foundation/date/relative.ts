// "3 days ago" is a decision before it is a string: which unit, which count,
// which direction. Making the decision a value — a RelativeStep — is what lets a
// host localise it through its own message catalogue instead of unpicking an Intl
// string, and it is what makes the rule testable without a locale. The default
// English label is a rendering of the step, not part of the rule.
//
// Both days are arguments. Nothing here reads a clock: a label rendered from
// `Date.now()` says one thing on the server and another in the browser a second
// later, and the same test fails on a slow machine. The package's
// `formatRelative` owns the Intl rendering of relative time; this module owns the
// step that rendering is built on, so the two cannot disagree about when eight
// days becomes "last week".
//
// The ladder, and its counting, are deliberate: days under a week, weeks under a
// month, months under a year, years after that. Days and weeks floor from the day
// count, because a week is exactly seven days and a rounded count would say "1
// week" on day four — a person reads that as a week and then finds three days
// short. Months and years cannot floor from the day count: no month has a fixed
// length, so dividing by a mean one (30.44 days, 365.25) turns a century into "99
// years", because a hundred years holds 24 leap days and not 25. They count whole
// calendar months instead — the month has rolled over to the same day of the
// month, or to its last day — which is what "a month ago" means to the person
// reading it. The count is never below one for a non-zero distance, so eight days
// is "1 week" and not "this week".
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import { daysInMonth, differenceInDays } from "@ui-kit/date";
import type { DayKey } from "./day";

/**
 * The units a relative label uses. Days cover the first week, then weeks, then
 * months and years; a duration in minutes or seconds is a different question and
 * a different module.
 * @experimental
 */
export type RelativeUnit = "day" | "week" | "month" | "year";

/**
 * Which side of the reference day a date falls on, as a sign.
 * @experimental
 */
export type RelativeDirection = -1 | 0 | 1;

/**
 * How far one day is from another, as a value a renderer can label.
 * @experimental
 */
export interface RelativeStep {
  /** Whole calendar days from the reference to the date; negative when earlier. */
  readonly days: number;
  /** The count in {@link unit}, signed the same way; zero only for today. */
  readonly value: number;
  /** The unit the count is in. */
  readonly unit: RelativeUnit;
  /** The sign of {@link days}, which a renderer switches on. */
  readonly direction: RelativeDirection;
}

/** Ladder boundaries in absolute days: under a week, under a month, under a year. */
const WEEK = 7;
const MONTH = 30;
const YEAR = 365;

/**
 * How far `to` is from `from`, as a unit and a count.
 *
 * `from` is the reference (the host's today) and `to` is the day being labelled,
 * which is the opposite argument order from the package's `formatRelative`
 * because it reads in the caller's sentence: "how far is this date from today".
 * A unit appears only once a whole one has passed, so every non-zero answer names
 * at least one unit of its own.
 * @experimental
 */
export function relativeStep(from: DayKey, to: DayKey): RelativeStep {
  const days = differenceInDays(from, to);
  const magnitude = Math.abs(days);
  const direction: RelativeDirection = days < 0 ? -1 : days > 0 ? 1 : 0;
  if (direction === 0) {
    return { days: 0, value: 0, unit: "day", direction: 0 };
  }
  const sign = direction;
  if (magnitude < WEEK) {
    return { days, value: days, unit: "day", direction };
  }
  if (magnitude < MONTH) {
    return {
      days,
      value: sign * Math.max(1, Math.floor(magnitude / WEEK)),
      unit: "week",
      direction,
    };
  }
  const months = wholeMonthsBetween(sign < 0 ? to : from, sign < 0 ? from : to);
  if (magnitude < YEAR) {
    return { days, value: sign * Math.max(1, months), unit: "month", direction };
  }
  return {
    days,
    value: sign * Math.max(1, Math.floor(months / 12)),
    unit: "year",
    direction,
  };
}

/**
 * Whole calendar months from an earlier day to a later one.
 *
 * The month count, then one back when the later day has not reached the same day
 * of the month — or the later month's last day, so January 31st to February 28th
 * is a month and not nought. Calendar months rather than a division because a
 * month has no fixed length and the mean length is wrong at every boundary a
 * person checks.
 */
function wholeMonthsBetween(earlier: DayKey, later: DayKey): number {
  let months = (later.year - earlier.year) * 12 + (later.month - earlier.month);
  const reached = Math.min(earlier.day, daysInMonth(later.year, later.month));
  if (later.day < reached) {
    months -= 1;
  }
  return Math.max(0, months);
}

/**
 * Turns a step into text: what a host's catalogue, or {@link englishRelative},
 * does.
 * @experimental
 */
export type RelativeFormatter = (step: RelativeStep) => string;

/** The English plural of a unit, chosen by the count rather than by the sign. */
function unitWord(unit: RelativeUnit, count: number): string {
  return count === 1 ? unit : `${unit}s`;
}

/**
 * The step as English: "today", "yesterday", "3 days ago", "in 2 weeks".
 *
 * The default, not the contract. A host with a message catalogue formats the
 * step itself (the count and the unit are numbers and enum members, which is what
 * a catalogue wants), so the only words this file owns are the fallback ones.
 * "Yesterday" and "tomorrow" are spelled out for a single day because that is how
 * people say it; everything else is a count, with the plural decided by the count
 * — one day, two days, and never "1 days".
 * @experimental
 */
export function englishRelative(step: RelativeStep): string {
  if (step.direction === 0) {
    return "today";
  }
  const count = Math.abs(step.value);
  if (step.unit === "day" && count === 1) {
    return step.direction < 0 ? "yesterday" : "tomorrow";
  }
  const phrase = `${String(count)} ${unitWord(step.unit, count)}`;
  return step.direction < 0 ? `${phrase} ago` : `in ${phrase}`;
}

/**
 * The label for `to` relative to `from`, in English unless a formatter says
 * otherwise.
 *
 * Both arguments, never the clock, so the same call in a test, on the server and
 * in the browser produces the same string; a host that renders "today" from
 * `Date.now()` renders it on the server and hydrates it as "yesterday" at
 * midnight.
 * @experimental
 */
export function formatRelativeDay(
  from: DayKey,
  to: DayKey,
  format: RelativeFormatter = englishRelative,
): string {
  return format(relativeStep(from, to));
}