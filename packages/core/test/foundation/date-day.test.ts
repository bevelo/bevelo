import { describe, expect, it } from "vite-plus/test";
import {
  clampDayKey,
  compareDays,
  dayFromId,
  dayId,
  dayOf,
  isDayKey,
  sameDay,
  shiftDays,
  shiftMonths,
} from "../../src/foundation/date/day";
import type { DayKey } from "../../src/foundation/date/day";
import {
  ISO_WEEK,
  MONDAY_WEEK,
  SATURDAY_WEEK,
  SUNDAY_WEEK,
  weekOf,
  weekOneStart,
  weekPolicy,
  weeksInWeekYear,
  weekStartOf,
} from "../../src/foundation/date/week";
import { weekendFor, weekPolicyFor } from "../../src/foundation/date/locale";

const date = (year: number, month: number, day: number): DayKey => ({ year, month, day });

describe("day keys", () => {
  it("builds a day only for a date that exists", () => {
    expect(dayOf(2024, 2, 29)).toEqual(date(2024, 2, 29));
    expect(dayOf(2023, 2, 29)).toBeUndefined();
    expect(dayOf(2024, 2, 30)).toBeUndefined();
    expect(dayOf(2024, 4, 31)).toBeUndefined();
    expect(dayOf(2024, 0, 1)).toBeUndefined();
    expect(dayOf(2024, 13, 1)).toBeUndefined();
    expect(dayOf(2024, 1, 0)).toBeUndefined();
    expect(dayOf(2024, 1.5, 1)).toBeUndefined();
    expect(dayOf(2024, 1, 1.5)).toBeUndefined();
    expect(dayOf(Number.NaN, 1, 1)).toBeUndefined();
    expect(dayOf(Number.POSITIVE_INFINITY, 1, 1)).toBeUndefined();
    expect(dayOf(2 ** 53, 1, 1)).toBeUndefined();
  });

  it("names days before the epoch and in year zero", () => {
    expect(dayOf(0, 1, 1)).toEqual(date(0, 1, 1));
    expect(dayOf(-1, 12, 31)).toEqual(date(-1, 12, 31));
    expect(dayOf(1582, 10, 10)).toEqual(date(1582, 10, 10));
  });

  it("guards a boundary value", () => {
    expect(isDayKey(date(2024, 3, 5))).toBe(true);
    expect(isDayKey({ year: 2024, month: 3 })).toBe(false);
    expect(isDayKey({ year: 2024, month: 3, day: 0 })).toBe(false);
    expect(isDayKey("2024-03-05")).toBe(false);
    expect(isDayKey(null)).toBe(false);
    expect(isDayKey(undefined)).toBe(false);
    expect(isDayKey([2024, 3, 5])).toBe(false);
  });

  it("keeps an id that round-trips", () => {
    expect(dayId(date(2024, 3, 5))).toBe("2024-03-05");
    expect(dayFromId("2024-03-05")).toEqual(date(2024, 3, 5));
    expect(dayFromId("0000-01-01")).toEqual(date(0, 1, 1));
    expect(dayId(date(10000, 1, 1))).toBe("+010000-01-01");
    expect(dayFromId("+010000-01-01")).toEqual(date(10000, 1, 1));
    expect(dayId(date(-1, 12, 31))).toBe("-000001-12-31");
    expect(dayFromId("-000001-12-31")).toEqual(date(-1, 12, 31));
  });

  it("refuses anything an id is not", () => {
    expect(dayFromId("2024-02-30")).toBeUndefined();
    expect(dayFromId("3/5/2024")).toBeUndefined();
    expect(dayFromId("2024-3-5")).toBeUndefined();
    expect(dayFromId("24-03-05")).toBeUndefined();
    expect(dayFromId("2024-03-05T00:00:00")).toBeUndefined();
    expect(dayFromId(" 2024-03-05")).toBeUndefined();
    expect(dayFromId("")).toBeUndefined();
  });

  it("orders days by the day they name", () => {
    expect(compareDays(date(2024, 3, 5), date(2024, 3, 6))).toBe(-1);
    expect(compareDays(date(2024, 3, 6), date(2024, 3, 5))).toBe(1);
    expect(compareDays(date(2024, 3, 5), { year: 2024, month: 3, day: 5 })).toBe(0);
    expect(compareDays(date(2023, 12, 31), date(2024, 1, 1))).toBe(-1);
    expect(compareDays(date(-1, 12, 31), date(0, 1, 1))).toBe(-1);
    expect(sameDay(date(2024, 3, 5), { year: 2024, month: 3, day: 5 })).toBe(true);
    expect(sameDay(date(2024, 3, 5), date(2024, 3, 6))).toBe(false);
  });

  it("shifts by whole days across every boundary", () => {
    expect(shiftDays(date(2024, 2, 28), 1)).toEqual(date(2024, 2, 29));
    expect(shiftDays(date(2023, 2, 28), 1)).toEqual(date(2023, 3, 1));
    expect(shiftDays(date(2024, 12, 31), 1)).toEqual(date(2025, 1, 1));
    expect(shiftDays(date(2024, 1, 1), -1)).toEqual(date(2023, 12, 31));
    expect(shiftDays(date(0, 1, 1), -1)).toEqual(date(-1, 12, 31));
    expect(shiftDays(date(1970, 1, 1), 10_000)).toEqual(date(1997, 5, 19));
  });

  it("keeps a shift to whole steps and never throws on a bad count", () => {
    const day = date(2024, 3, 5);
    const moved = shiftDays(day, 0);
    expect(moved).toEqual(day);
    // A copy, so a caller that mutates the result cannot move the grid's day.
    expect(moved).not.toBe(day);
    expect(shiftDays(day, 1.9)).toEqual(date(2024, 3, 6));
    expect(shiftDays(day, -1.9)).toEqual(date(2024, 3, 4));
    expect(shiftDays(day, Number.NaN)).toEqual(day);
    expect(shiftDays(day, Number.POSITIVE_INFINITY)).toEqual(day);
  });

  it("clamps a shift by months to the target month's length", () => {
    expect(shiftMonths(date(2023, 1, 31), 1)).toEqual(date(2023, 2, 28));
    expect(shiftMonths(date(2024, 1, 31), 1)).toEqual(date(2024, 2, 29));
    expect(shiftMonths(date(2024, 3, 31), -1)).toEqual(date(2024, 2, 29));
    expect(shiftMonths(date(2024, 12, 31), 1)).toEqual(date(2025, 1, 31));
    expect(shiftMonths(date(2024, 1, 15), 12)).toEqual(date(2025, 1, 15));
    expect(shiftMonths(date(2024, 1, 15), -13)).toEqual(date(2022, 12, 15));
  });

  it("keeps a month shift to whole steps too", () => {
    const day = date(2024, 1, 31);
    const same = shiftMonths(day, 0);
    expect(same).toEqual(day);
    expect(same).not.toBe(day);
    expect(shiftMonths(day, 1.9)).toEqual(date(2024, 2, 29));
    expect(shiftMonths(day, Number.NaN)).toEqual(day);
  });

  it("clamps into a window without touching the window", () => {
    const window = { min: date(2024, 3, 10), max: date(2024, 3, 20) };
    const inside = date(2024, 3, 15);
    expect(clampDayKey(inside, window)).toBe(inside);
    const before = clampDayKey(date(2024, 3, 1), window);
    expect(before).toEqual(date(2024, 3, 10));
    expect(before).not.toBe(window.min);
    expect(clampDayKey(date(2024, 3, 31), window)).toEqual(date(2024, 3, 20));
    expect(clampDayKey(date(2024, 3, 1), {})).toEqual(date(2024, 3, 1));
    expect(clampDayKey(date(2024, 3, 1), { max: date(2024, 2, 1) })).toEqual(
      date(2024, 2, 1),
    );
  });

  it("lets the min rule win a reversed window", () => {
    const window = { min: date(2024, 3, 10), max: date(2024, 3, 1) };
    expect(clampDayKey(date(2024, 3, 5), window)).toEqual(date(2024, 3, 10));
  });
});

describe("week policies", () => {
  it("normalises a policy built from numbers a host supplied", () => {
    expect(weekPolicy({ firstDay: 7 }).firstDay).toBe(0);
    expect(weekPolicy({ firstDay: -1 }).firstDay).toBe(6);
    expect(weekPolicy({ firstDay: 7.9 }).firstDay).toBe(0);
    expect(weekPolicy({ firstDay: Number.NaN }).firstDay).toBe(0);
    expect(weekPolicy({ firstDay: 1 }).minimalDays).toBe(1);
    expect(weekPolicy({ firstDay: 1, minimalDays: 0 }).minimalDays).toBe(1);
    expect(weekPolicy({ firstDay: 1, minimalDays: 9 }).minimalDays).toBe(7);
    expect(weekPolicy({ firstDay: 1, minimalDays: 2.7 }).minimalDays).toBe(2);
    expect(weekPolicy({ firstDay: 1, minimalDays: Number.NaN }).minimalDays).toBe(1);
  });

  it("declares the three columns as presets", () => {
    expect(ISO_WEEK).toEqual({ firstDay: 1, minimalDays: 4 });
    expect(SUNDAY_WEEK).toEqual({ firstDay: 0, minimalDays: 1 });
    expect(MONDAY_WEEK).toEqual({ firstDay: 1, minimalDays: 1 });
    expect(SATURDAY_WEEK).toEqual({ firstDay: 6, minimalDays: 1 });
  });

  it("starts a week on the policy's column", () => {
    const wednesday = date(2024, 1, 3);
    expect(weekStartOf(wednesday, SUNDAY_WEEK)).toEqual(date(2023, 12, 31));
    expect(weekStartOf(wednesday, MONDAY_WEEK)).toEqual(date(2024, 1, 1));
    expect(weekStartOf(wednesday, SATURDAY_WEEK)).toEqual(date(2023, 12, 30));
    expect(weekStartOf(date(2024, 1, 1), MONDAY_WEEK)).toEqual(date(2024, 1, 1));
  });

  it("numbers ISO weeks the way ISO does", () => {
    expect(weekOf(date(2024, 1, 1), ISO_WEEK)).toEqual({ year: 2024, week: 1 });
    expect(weekOf(date(2023, 12, 31), ISO_WEEK)).toEqual({ year: 2023, week: 52 });
    expect(weekOf(date(2021, 1, 1), ISO_WEEK)).toEqual({ year: 2020, week: 53 });
    expect(weekOf(date(2020, 12, 31), ISO_WEEK)).toEqual({ year: 2020, week: 53 });
    expect(weekOf(date(2024, 12, 30), ISO_WEEK)).toEqual({ year: 2025, week: 1 });
    expect(weekOf(date(2016, 1, 3), ISO_WEEK)).toEqual({ year: 2015, week: 53 });
    expect(weekOf(date(2016, 1, 4), ISO_WEEK)).toEqual({ year: 2016, week: 1 });
    expect(weekOf(date(2024, 6, 10), ISO_WEEK)).toEqual({ year: 2024, week: 24 });
  });

  it("numbers a Sunday week from the week that holds January 1", () => {
    expect(weekOf(date(2023, 12, 31), SUNDAY_WEEK)).toEqual({ year: 2024, week: 1 });
    expect(weekOf(date(2024, 1, 1), SUNDAY_WEEK)).toEqual({ year: 2024, week: 1 });
    expect(weekOf(date(2024, 1, 7), SUNDAY_WEEK)).toEqual({ year: 2024, week: 2 });
    expect(weekOf(date(2024, 12, 28), SUNDAY_WEEK)).toEqual({ year: 2024, week: 52 });
    expect(weekOf(date(2024, 12, 29), SUNDAY_WEEK)).toEqual({ year: 2025, week: 1 });
    expect(weekOf(date(2025, 12, 31), SUNDAY_WEEK)).toEqual({ year: 2026, week: 1 });
  });

  it("numbers a Saturday week from its own column", () => {
    expect(weekOf(date(2026, 1, 2), SATURDAY_WEEK)).toEqual({ year: 2026, week: 1 });
    expect(weekOf(date(2026, 1, 3), SATURDAY_WEEK)).toEqual({ year: 2026, week: 2 });
    expect(weekOf(date(2026, 1, 8), SATURDAY_WEEK)).toEqual({ year: 2026, week: 2 });
  });

  it("names the first day of week 1", () => {
    expect(weekOneStart(2024, ISO_WEEK)).toEqual(date(2024, 1, 1));
    expect(weekOneStart(2023, ISO_WEEK)).toEqual(date(2023, 1, 2));
    expect(weekOneStart(2025, ISO_WEEK)).toEqual(date(2024, 12, 30));
    expect(weekOneStart(2024, SUNDAY_WEEK)).toEqual(date(2023, 12, 31));
    expect(weekOneStart(2025, SUNDAY_WEEK)).toEqual(date(2024, 12, 29));
    expect(weekOneStart(2026, SATURDAY_WEEK)).toEqual(date(2025, 12, 27));
  });

  it("counts the weeks a week-year has", () => {
    expect(weeksInWeekYear(2015, ISO_WEEK)).toBe(53);
    expect(weeksInWeekYear(2020, ISO_WEEK)).toBe(53);
    expect(weeksInWeekYear(2021, ISO_WEEK)).toBe(52);
    expect(weeksInWeekYear(2024, ISO_WEEK)).toBe(52);
    expect(weeksInWeekYear(2026, ISO_WEEK)).toBe(53);
    expect(weeksInWeekYear(2024, SUNDAY_WEEK)).toBe(52);
    expect(weeksInWeekYear(2026, SUNDAY_WEEK)).toBe(52);
  });

  it("never numbers a day beyond its year's weeks", () => {
    const start = date(2019, 12, 1);
    for (let index = 0; index < 500; index += 1) {
      const day = shiftDays(start, index);
      const { year, week } = weekOf(day, ISO_WEEK);
      expect(week).toBeGreaterThanOrEqual(1);
      expect(week).toBeLessThanOrEqual(weeksInWeekYear(year, ISO_WEEK));
    }
  });
});

describe("locale week policies", () => {
  it("reads the first column from the locale", () => {
    expect(weekPolicyFor("en-US").firstDay).toBe(0);
    expect(weekPolicyFor("de-DE").firstDay).toBe(1);
    expect(weekPolicyFor("en-GB").firstDay).toBe(1);
    expect(weekPolicyFor("ar-EG").firstDay).toBe(6);
  });

  it("reads the locale's week-1 rule, including CLDR's four-day regions", () => {
    expect(weekPolicyFor("en-US").minimalDays).toBe(1);
    expect(weekPolicyFor("de-DE").minimalDays).toBe(4);
    expect(weekPolicyFor("en-GB").minimalDays).toBe(4);
    expect(weekPolicyFor("ar-EG").minimalDays).toBe(1);
    // Same first column as en-GB, different numbering: the reason the table exists.
    expect(weekPolicyFor("en-US").minimalDays).not.toBe(weekPolicyFor("en-GB").minimalDays);
  });

  it("lets the -u-fw- extension choose the column", () => {
    expect(weekPolicyFor("en-US-u-fw-mon").firstDay).toBe(1);
    expect(weekPolicyFor("en-US-u-fw-sat").firstDay).toBe(6);
    expect(weekPolicyFor("de-DE-u-fw-sun").firstDay).toBe(0);
  });

  it("falls back to ISO for a tag the runtime cannot read", () => {
    expect(weekPolicyFor("not a locale")).toEqual(ISO_WEEK);
    expect(weekPolicyFor("")).toEqual(ISO_WEEK);
    expect(weekPolicyFor("\u0000")).toEqual(ISO_WEEK);
  });

  it("answers the same value on the second call", () => {
    const first = weekPolicyFor("en-GB");
    expect(weekPolicyFor("en-GB")).toBe(first);
    const weekend = weekendFor("ar-EG");
    expect(weekendFor("ar-EG")).toBe(weekend);
  });

  it("reads the weekend from the locale rather than assuming Saturday and Sunday", () => {
    expect([...weekendFor("en-US")].sort()).toEqual([0, 6]);
    expect([...weekendFor("ar-EG")].sort()).toEqual([5, 6]);
    expect([...weekendFor("fa-IR")]).toEqual([5]);
    expect([...weekendFor("not a locale")].sort()).toEqual([0, 6]);
  });
});
