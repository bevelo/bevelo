// Every other module in this folder is zone-free by construction: a civil day has
// no instant, so "add a day" cannot cross a DST transition and no function here
// needs the tz database. This is the one that names a zone, and it exists for the
// questions only a zone can answer: which day it is at an instant, the instants a
// day begins and ends, and — the reason the module exists — the instant that is
// "the same wall clock, one day later". Adding 86,400,000 to an epoch is not
// that: across a spring-forward the reminder drifts to 10:00, and across a
// fall-back it fires twice.
//
// The platform work is @bevelo/date's `timezone` module: Intl holds the tz
// database, and the two DST disambiguations are the package's documented policy —
// a wall clock that does not exist (the skipped hour) shifts forward, and one that
// occurs twice (the repeated hour) resolves to the earlier instant. This file
// composes those functions and hands the zone to the package, never to Intl
// directly, so that policy has one implementation and a test can rely on it from
// here.
//
// A zone the runtime does not know, a non-finite instant or an unresolvable civil
// time is a RangeError from the package, passed through: unlike a day key, which
// is a value a person can get wrong by typing, a zone name is configuration, and a
// calendar that silently picked UTC for "Europe/Berlinn" would be wrong in a way
// nobody notices until a booking is an hour out.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import {
  addDays,
  civilInZone,
  differenceInDays,
  fromDate,
  instantFor,
  toDate,
} from "@bevelo/date";
import type { DayKey } from "./day";

/** Whole days a count means; fractions truncate, non-finite counts count as zero. */
function stepsOf(count: number): number {
  return Number.isFinite(count) ? Math.trunc(count) : 0;
}

/**
 * The day it is in a zone at an instant.
 *
 * The question a calendar header, a "Today" button and a reminder schedule ask,
 * and the one a UTC-only answer gets wrong for half the world for part of every
 * day: at 23:30 in Los Angeles it is already tomorrow in Berlin.
 *
 * @throws RangeError when the instant is not finite or the zone is unknown.
 * @experimental
 */
export function dayKeyIn(instant: number, timeZone: string): DayKey {
  return civilInZone(instant, timeZone);
}

/**
 * The instants a day begins and ends in a zone, and how long it lasts.
 * @experimental
 */
export interface DayBounds {
  /** The first instant of the day, normally local midnight. */
  readonly start: number;
  /** The first instant of the next day, i.e. the exclusive end of this one. */
  readonly end: number;
  /** 24 hours normally, 23 when the clocks spring forward, 25 when they fall back. */
  readonly lengthMs: number;
}

/**
 * The instants a day begins and ends in a zone.
 *
 * `lengthMs` is derived from the two instants rather than from a DST flag, so a
 * zone that shifts by half an hour reports 23.5 hours and one that shifts by two
 * reports 22; anything that hardcoded 23/24/25 would misreport those zones.
 *
 * @throws RangeError when the day is not a valid civil date, the zone is unknown,
 * or the day cannot be represented as an instant.
 * @experimental
 */
export function dayBoundsIn(day: DayKey, timeZone: string): DayBounds {
  const start = instantFor(day, timeZone);
  const end = instantFor(addDays(day, 1), timeZone);
  return { start, end, lengthMs: end - start };
}

/**
 * The instant that is `days` later at the same wall clock in the same zone.
 *
 * The operation a repeating booking actually asks for: "every day at 09:00" means
 * 09:00 on every local day, so the instant moves by the day's *wall clock* and the
 * epoch moves by 23 or 25 hours across a transition. The alternative — adding
 * `days * 86_400_000` — is right until the clocks change and then permanently an
 * hour out for the rest of the series.
 *
 * The wall clock is kept to the millisecond, so a series started at 09:00:00.250
 * keeps its quarter second. A wall clock that does not exist on the target day
 * (the skipped hour) follows the package's policy and shifts forward by the gap;
 * one that occurs twice resolves to the earlier instant.
 *
 * @throws RangeError when the instant is not finite, the zone is unknown, or the
 * target wall clock cannot be represented.
 * @experimental
 */
export function addDaysKeepingWallClock(instant: number, days: number, timeZone: string): number {
  const civil = fromDate(new Date(instant), timeZone);
  const target = { date: addDays(civil.date, stepsOf(days)), time: civil.time };
  return toDate(target, timeZone).getTime();
}

/**
 * Whole calendar days from one instant to another, in a zone: positive when the
 * second is on a later day.
 *
 * Counted on the days, not on the instants: 23:00 to 01:00 the next day is one
 * day, and 00:30 to 23:30 of the same day is zero — a difference in milliseconds
 * would call the first two hours and the second twenty-three, and a label built
 * on it says "3 days ago" for a lunch that was three days ago at 23:00.
 *
 * @throws RangeError when either instant is not finite or the zone is unknown.
 * @experimental
 */
export function dayDifferenceIn(from: number, to: number, timeZone: string): number {
  return differenceInDays(civilInZone(from, timeZone), civilInZone(to, timeZone));
}