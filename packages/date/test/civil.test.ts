import { describe, expect, it } from "vite-plus/test";
import {
  dayOfWeek,
  dayOfYear,
  daysInMonth,
  fromDate,
  fromEpochDay,
  isLeapYear,
  isValidDate,
  toDate,
  toEpochDay,
} from "../src/index";

describe("epoch-day conversion", () => {
  it("anchors the epoch at 1970-01-01", () => {
    expect(toEpochDay({ year: 1970, month: 1, day: 1 })).toBe(0);
    expect(toEpochDay({ year: 1969, month: 12, day: 31 })).toBe(-1);
    expect(fromEpochDay(0)).toEqual({ year: 1970, month: 1, day: 1 });
    expect(fromEpochDay(-1)).toEqual({ year: 1969, month: 12, day: 31 });
  });

  it("matches known pre-1970 and far-future anchors", () => {
    expect(toEpochDay({ year: 1900, month: 1, day: 1 })).toBe(-25567);
    expect(toEpochDay({ year: 2000, month: 1, day: 1 })).toBe(10957);
    expect(toEpochDay({ year: 2100, month: 12, day: 31 })).toBe(47846);
    expect(fromEpochDay(10957)).toEqual({ year: 2000, month: 1, day: 1 });
    expect(fromEpochDay(-25567)).toEqual({ year: 1900, month: 1, day: 1 });
  });

  it("round-trips every day from 1900 through 2100", () => {
    const start = toEpochDay({ year: 1900, month: 1, day: 1 });
    const end = toEpochDay({ year: 2100, month: 12, day: 31 });
    const failures: string[] = [];
    for (let day = start; day <= end; day += 1) {
      const date = fromEpochDay(day);
      if (toEpochDay(date) !== day) {
        failures.push(`${day} -> ${JSON.stringify(date)}`);
      }
    }
    expect(failures).toEqual([]);
    expect(end - start + 1).toBe(73414);
  });

  it("round-trips days far outside the Date range", () => {
    for (const day of [-1_000_000, -720_000, 1_000_000, 2_000_000]) {
      expect(toEpochDay(fromEpochDay(day))).toBe(day);
    }
    // Cross-checked against Date's UTC fields for the same day count.
    expect(fromEpochDay(-1_000_000)).toEqual({ year: -768, month: 2, day: 4 });
    expect(fromEpochDay(1_000_000)).toEqual({ year: 4707, month: 11, day: 29 });
    expect(fromEpochDay(2_000_000)).toEqual({ year: 7445, month: 10, day: 25 });
  });

  it("rejects nonsense epoch days and invalid dates", () => {
    expect(() => fromEpochDay(1.5)).toThrow(RangeError);
    expect(() => fromEpochDay(Number.NaN)).toThrow(RangeError);
    expect(() => toEpochDay({ year: 2024, month: 2, day: 30 })).toThrow(RangeError);
    expect(() => toEpochDay({ year: 2024, month: 13, day: 1 })).toThrow(RangeError);
  });
});

describe("calendar facts", () => {
  it("knows leap years across the Gregorian rules", () => {
    const cases: readonly [number, boolean][] = [
      [2000, true],
      [1900, false],
      [2024, true],
      [2023, false],
      [0, true],
      [-4, true],
      [-100, false],
      [2100, false],
    ];
    for (const [year, expected] of cases) {
      expect(isLeapYear(year)).toBe(expected);
    }
    expect(() => isLeapYear(2024.5)).toThrow(RangeError);
  });

  it("counts days in each month", () => {
    expect(daysInMonth(2024, 1)).toBe(31);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2024, 4)).toBe(30);
    expect(daysInMonth(2024, 7)).toBe(31);
    expect(daysInMonth(2024, 12)).toBe(31);
    expect(() => daysInMonth(2024, 0)).toThrow(RangeError);
    expect(() => daysInMonth(2024, 13)).toThrow(RangeError);
  });

  it("validates civil dates", () => {
    expect(isValidDate({ year: 2024, month: 2, day: 29 })).toBe(true);
    expect(isValidDate({ year: 2023, month: 2, day: 29 })).toBe(false);
    expect(isValidDate({ year: 2024, month: 4, day: 31 })).toBe(false);
    expect(isValidDate({ year: 2024, month: 0, day: 1 })).toBe(false);
    expect(isValidDate({ year: 2024, month: 1, day: 0 })).toBe(false);
    expect(isValidDate({ year: 2024, month: 1.5, day: 1 })).toBe(false);
    expect(isValidDate({ year: Number.NaN, month: 1, day: 1 })).toBe(false);
    expect(isValidDate(null)).toBe(false);
    expect(isValidDate("2024-01-01")).toBe(false);
    expect(isValidDate(undefined)).toBe(false);
  });

  it("computes weekdays with Sunday as 0", () => {
    expect(dayOfWeek({ year: 1970, month: 1, day: 1 })).toBe(4);
    expect(dayOfWeek({ year: 2021, month: 1, day: 3 })).toBe(0);
    expect(dayOfWeek({ year: 2024, month: 3, day: 5 })).toBe(2);
    expect(dayOfWeek({ year: 2024, month: 3, day: 9 })).toBe(6);
    expect(dayOfWeek({ year: 1969, month: 12, day: 31 })).toBe(3);
  });

  it("computes ordinal days", () => {
    expect(dayOfYear({ year: 2024, month: 1, day: 1 })).toBe(1);
    expect(dayOfYear({ year: 2024, month: 2, day: 29 })).toBe(60);
    expect(dayOfYear({ year: 2024, month: 12, day: 31 })).toBe(366);
    expect(dayOfYear({ year: 2023, month: 12, day: 31 })).toBe(365);
    expect(dayOfYear({ year: 1969, month: 12, day: 31 })).toBe(365);
  });
});

describe("Date boundary", () => {
  it("round-trips a local Date", () => {
    const instant = new Date(2024, 5, 15, 12, 34, 56, 789);
    const civil = fromDate(instant);
    expect(civil).toEqual({
      date: { year: 2024, month: 6, day: 15 },
      time: { hour: 12, minute: 34, second: 56, millisecond: 789 },
    });
    expect(toDate(civil).getTime()).toBe(instant.getTime());
  });

  it("reads and writes UTC when the zone is UTC", () => {
    const instant = new Date("2024-03-05T09:07:05.004Z");
    const civil = fromDate(instant, "UTC");
    expect(civil).toEqual({
      date: { year: 2024, month: 3, day: 5 },
      time: { hour: 9, minute: 7, second: 5, millisecond: 4 },
    });
    expect(toDate(civil, "UTC").toISOString()).toBe("2024-03-05T09:07:05.004Z");
  });

  it("holds years 0..99 without the constructor's 1900 offset", () => {
    const civil = { date: { year: 50, month: 6, day: 1 }, time: { hour: 0, minute: 0, second: 0, millisecond: 0 } };
    const instant = toDate(civil, "UTC");
    expect(instant.getUTCFullYear()).toBe(50);
    expect(fromDate(instant, "UTC")).toEqual(civil);
    expect(toDate({ year: 50, month: 6, day: 1 }, "UTC").getUTCFullYear()).toBe(50);
  });

  it("converts a wall clock in an explicit zone", () => {
    const instant = new Date("2024-03-05T14:07:00.000Z");
    expect(fromDate(instant, "Asia/Tokyo")).toEqual({
      date: { year: 2024, month: 3, day: 5 },
      time: { hour: 23, minute: 7, second: 0, millisecond: 0 },
    });
    expect(fromDate(instant, "America/Los_Angeles")).toEqual({
      date: { year: 2024, month: 3, day: 5 },
      time: { hour: 6, minute: 7, second: 0, millisecond: 0 },
    });
  });

  it("shifts a nonexistent local time forward by the DST gap", () => {
    // 02:30 never happens in New York on 2021-03-14; the documented policy maps
    // it to the instant one hour later (03:30 EDT).
    const instant = toDate(
      { date: { year: 2021, month: 3, day: 14 }, time: { hour: 2, minute: 30, second: 0, millisecond: 0 } },
      "America/New_York",
    );
    expect(instant.toISOString()).toBe("2021-03-14T07:30:00.000Z");
    expect(fromDate(instant, "America/New_York")).toEqual({
      date: { year: 2021, month: 3, day: 14 },
      time: { hour: 3, minute: 30, second: 0, millisecond: 0 },
    });
  });

  it("resolves an ambiguous local time to the earlier instant", () => {
    // 01:30 happens twice in New York on 2021-11-07: 05:30Z (EDT) and 06:30Z (EST).
    const instant = toDate(
      { date: { year: 2021, month: 11, day: 7 }, time: { hour: 1, minute: 30, second: 0, millisecond: 0 } },
      "America/New_York",
    );
    expect(instant.toISOString()).toBe("2021-11-07T05:30:00.000Z");
    expect(fromDate(new Date("2021-11-07T06:30:00.000Z"), "America/New_York")).toEqual({
      date: { year: 2021, month: 11, day: 7 },
      time: { hour: 1, minute: 30, second: 0, millisecond: 0 },
    });
  });

  it("rejects invalid boundary input", () => {
    expect(() => fromDate(new Date("not a date"))).toThrow(RangeError);
    expect(() => fromDate(new Date("2024-01-01T00:00:00Z"), "Not/AZone")).toThrow(RangeError);
    expect(() => toDate({ year: 2024, month: 1, day: 1 }, "Not/AZone")).toThrow(RangeError);
    expect(() => toDate({ date: { year: 2024, month: 2, day: 30 }, time: { hour: 0, minute: 0, second: 0, millisecond: 0 } })).toThrow(
      RangeError,
    );
    expect(() => toDate({ date: { year: 2024, month: 1, day: 1 }, time: { hour: 24, minute: 0, second: 0, millisecond: 0 } })).toThrow(
      RangeError,
    );
  });
});
