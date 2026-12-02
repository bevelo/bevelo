// Which day a locale starts its week on, how many days its first week needs and
// which days it treats as the weekend come from the runtime's own locale data:
// the CLDR tables a date library would ship are already inside Intl, and a
// hand-written copy is wrong for most of the world and stale for the rest.
//
// This is the folder's one *locale* edge — zone.ts owns the other platform fact,
// the timezone — and it is split accordingly: week.ts owns what a policy means
// and takes one as data; this file only reads a locale tag and answers with a
// policy. Nothing else in the domain mentions a locale, so every decision stays
// testable without one.
//
// The runtime reports the first day and the weekend, but V8 does not report
// `minimalDays`, so the one table that has to exist is CLDR's list of regions
// whose week 1 needs four days. It is data, not logic: a region missing from it
// gets the CLDR default of one day, which is right for the regions CLDR lists
// with one. Rejected alternative: derive it from the offset between the locale's
// first day and ISO's — that is wrong for a region like the UK, which starts on
// Monday and still numbers weeks the ISO way, and right by accident everywhere
// else.
//
// A runtime that cannot report a first day (no `Intl.Locale`, or an engine
// without `getWeekInfo`) gets ISO back rather than CLDR's first-day table
// duplicated here. The `-u-fw-` extension still wins, because that is a fact on
// the tag itself rather than one the runtime has to know.
//
// @experimental — the shape may change in any minor release; it becomes stable
// when a component ships on it (docs/FOUNDATION-PLAN.md).

import type { Weekday } from "@bevelo/date";
import { ISO_WEEK, weekPolicy } from "./week";
import type { WeekPolicy } from "./week";

/**
 * CLDR's `weekData.minDays: 4` regions — the ones whose week 1 must contain four
 * days, so week numbers agree with ISO there.
 */
const FOUR_DAY_REGIONS = new Set(
  "AD AN AT AX BE BG CH CZ DE DK EE ES FI FJ FO FR GB GF GG GI GP GR HU IE IM IS IT JE LI LT LU MC MQ NL NO PL PT RE RU SE SJ SK SM VA WF YT".split(
    " ",
  ),
);

/** Intl numbers Monday as 1 through Sunday as 7; this package numbers Sunday 0. */
const WEEKDAY_BY_NAME = new Map<string, Weekday>([
  ["sun", 0],
  ["mon", 1],
  ["tue", 2],
  ["wed", 3],
  ["thu", 4],
  ["fri", 5],
  ["sat", 6],
]);

/** The two shapes engines have used for a locale's week data. */
interface RuntimeWeekInfo {
  readonly firstDay?: number;
  readonly weekend?: readonly number[];
  readonly minimalDays?: number;
}

const policyCache = new Map<string, WeekPolicy>();
const weekendCache = new Map<string, readonly Weekday[]>();

function localeOf(tag: string): Intl.Locale | undefined {
  if (typeof Intl === "undefined" || typeof Intl.Locale !== "function") {
    return undefined;
  }
  try {
    return new Intl.Locale(tag);
  } catch {
    // A malformed tag is a caller's data, not a reason a calendar cannot render.
    return undefined;
  }
}

function isWeekInfo(value: unknown): value is RuntimeWeekInfo {
  return typeof value === "object" && value !== null;
}

/** The runtime's week data, whatever this engine calls it. */
function weekInfoOf(locale: Intl.Locale): RuntimeWeekInfo | undefined {
  const getter: unknown = Reflect.get(locale, "getWeekInfo");
  if (typeof getter === "function") {
    try {
      const info: unknown = getter.call(locale);
      if (isWeekInfo(info)) {
        return info;
      }
    } catch {
      // Fall through to the property engines named `weekInfo`.
    }
  }
  const field: unknown = Reflect.get(locale, "weekInfo");
  return isWeekInfo(field) ? field : undefined;
}

/** A weekday from Intl's 1..7 (Monday first), or undefined when it is not one. */
function weekdayFromNumber(value: number | undefined): Weekday | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  const sundayBased = (Math.trunc(value) % 7 + 7) % 7;
  return sundayBased as Weekday;
}

/**
 * The first day a tag asks for through its `-u-fw-` extension, e.g.
 * `en-US-u-fw-mon`. Engines honour it in `getWeekInfo`, but a runtime without
 * that method still has the tag, so it is read from the tag first.
 */
function firstDayFromTag(locale: Intl.Locale): Weekday | undefined {
  const match = /-fw-([a-z]{3})\b/i.exec(locale.toString());
  return match === null ? undefined : WEEKDAY_BY_NAME.get((match[1] ?? "").toLowerCase());
}

/** The region a tag resolves to, or undefined when the runtime cannot say. */
function regionOf(locale: Intl.Locale): string | undefined {
  try {
    return locale.maximize().region;
  } catch {
    return undefined;
  }
}

function minimalDaysOf(locale: Intl.Locale, info: RuntimeWeekInfo | undefined): number {
  const reported = info?.minimalDays;
  if (reported !== undefined && Number.isFinite(reported)) {
    return Math.min(7, Math.max(1, Math.trunc(reported)));
  }
  const region = regionOf(locale);
  return region !== undefined && FOUR_DAY_REGIONS.has(region) ? 4 : 1;
}

/**
 * The week policy a locale asks for: the first column from the tag's
 * `-u-fw-` extension or the runtime's data, and the week-1 rule from the
 * runtime, from CLDR's four-day regions, or the locale default of one.
 *
 * Defaults to ISO for a tag the runtime cannot read (a malformed tag, a runtime
 * without `Intl.Locale`): Monday is the one answer that is wrong for fewer people
 * than any other guess, and it is the numbering a calendar prints.
 * @experimental
 */
export function weekPolicyFor(locale: string): WeekPolicy {
  const cached = policyCache.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  const resolved = resolvePolicy(locale);
  policyCache.set(locale, resolved);
  return resolved;
}

function resolvePolicy(locale: string): WeekPolicy {
  const tag = localeOf(locale);
  if (tag === undefined) {
    return ISO_WEEK;
  }
  const info = weekInfoOf(tag);
  const minimalDays = minimalDaysOf(tag, info);
  const extended = firstDayFromTag(tag);
  if (extended !== undefined) {
    return weekPolicy({ firstDay: extended, minimalDays });
  }
  const reported = weekdayFromNumber(info?.firstDay);
  if (reported !== undefined) {
    return weekPolicy({ firstDay: reported, minimalDays });
  }
  // A runtime that knows neither the extension nor the region's first day gets
  // the ISO week; a locale picker can pass its own policy when it knows better.
  return { firstDay: ISO_WEEK.firstDay, minimalDays };
}

/**
 * The days a locale treats as its weekend, as weekday indexes.
 *
 * Read rather than assumed [Saturday, Sunday]: in much of the Middle East the
 * weekend is Friday and Saturday, and a picker that blocks the wrong two days is
 * closed on the days people book and open on the day they do not.
 * @experimental
 */
export function weekendFor(locale: string): readonly Weekday[] {
  const cached = weekendCache.get(locale);
  if (cached !== undefined) {
    return cached;
  }
  const resolved = resolveWeekend(locale);
  weekendCache.set(locale, resolved);
  return resolved;
}

function resolveWeekend(locale: string): readonly Weekday[] {
  const tag = localeOf(locale);
  if (tag === undefined) {
    return [0, 6];
  }
  // Array.isArray rather than a cast: the field is Reflect-read, so a future
  // engine that renames or reshapes it must degrade to the default weekend
  // instead of throwing from a render.
  const reported = weekInfoOf(tag)?.weekend;
  const days = Array.isArray(reported) ? reported : [];
  const resolved: Weekday[] = [];
  for (const day of days) {
    const weekday = weekdayFromNumber(day);
    if (weekday === undefined || resolved.includes(weekday)) {
      continue;
    }
    resolved.push(weekday);
  }
  // [Saturday, Sunday] is the answer for the regions CLDR lists with that
  // weekend; a runtime that reports none gets it rather than an empty weekend,
  // which would silently make every day a working day.
  return resolved.length > 0 ? resolved : [0, 6];
}