import { describe, expect, it } from "vite-plus/test";
import {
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
} from "../src/index";

const date = (year: number, month: number, day: number) => ({ year, month, day });

describe("add", () => {
  it("moves across month, year and leap boundaries", () => {
    expect(addDays(date(2024, 2, 28), 1)).toEqual(date(2024, 2, 29));
    expect(addDays(date(2023, 2, 28), 1)).toEqual(date(2023, 3, 1));
    expect(addDays(date(2024, 1, 1), -1)).toEqual(date(2023, 12, 31));
    expect(addDays(date(2024, 3, 1), 0)).toEqual(date(2024, 3, 1));
    expect(addDays(date(2024, 1, 1), 366)).toEqual(date(2025, 1, 1));
    expect(addDays(date(2023, 1, 1), 365)).toEqual(date(2024, 1, 1));
  });

  it("clamps the day when adding months", () => {
    expect(addMonths(date(2024, 1, 31), 1)).toEqual(date(2024, 2, 29));
    expect(addMonths(date(2023, 1, 31), 1)).toEqual(date(2023, 2, 28));
    expect(addMonths(date(2024, 3, 31), -1)).toEqual(date(2024, 2, 29));
    expect(addMonths(date(2024, 5, 31), 1)).toEqual(date(2024, 6, 30));
    expect(addMonths(date(2024, 12, 15), 1)).toEqual(date(2025, 1, 15));
    expect(addMonths(date(2024, 1, 15), -13)).toEqual(date(2022, 12, 15));
    expect(addMonths(date(2024, 2, 29), 12)).toEqual(date(2025, 2, 28));
  });

  it("clamps Feb 29 when adding years", () => {
    expect(addYears(date(2024, 2, 29), 1)).toEqual(date(2025, 2, 28));
    expect(addYears(date(2024, 2, 29), 4)).toEqual(date(2028, 2, 29));
    expect(addYears(date(2024, 3, 5), -4)).toEqual(date(2020, 3, 5));
  });

  it("refuses fractional units", () => {
    expect(() => addDays(date(2024, 1, 1), 1.5)).toThrow(RangeError);
    expect(() => addMonths(date(2024, 1, 1), Number.NaN)).toThrow(RangeError);
    expect(() => addYears(date(2024, 1, 1), 0.5)).toThrow(RangeError);
  });
});

describe("boundaries", () => {
  it("finds month boundaries", () => {
    expect(startOfMonth(date(2024, 2, 15))).toEqual(date(2024, 2, 1));
    expect(endOfMonth(date(2024, 2, 15))).toEqual(date(2024, 2, 29));
    expect(endOfMonth(date(2023, 2, 1))).toEqual(date(2023, 2, 28));
    expect(endOfMonth(date(2024, 4, 30))).toEqual(date(2024, 4, 30));
  });

  it("finds week boundaries for any first day", () => {
    const tuesday = date(2024, 3, 5);
    expect(startOfWeek(tuesday, 0)).toEqual(date(2024, 3, 3));
    expect(endOfWeek(tuesday, 0)).toEqual(date(2024, 3, 9));
    expect(startOfWeek(tuesday, 1)).toEqual(date(2024, 3, 4));
    expect(endOfWeek(tuesday, 1)).toEqual(date(2024, 3, 10));
    // A Sunday belongs to the week that starts on it.
    expect(startOfWeek(date(2024, 3, 3), 0)).toEqual(date(2024, 3, 3));
    expect(startOfWeek(date(2024, 3, 3), 1)).toEqual(date(2024, 2, 26));
  });

  it("normalizes a day to itself and a date-time to midnight", () => {
    expect(startOfDay(date(2024, 3, 5))).toEqual(date(2024, 3, 5));
    expect(
      startOfDay({
        date: date(2024, 3, 5),
        time: { hour: 23, minute: 59, second: 59, millisecond: 999 },
      }),
    ).toEqual({ date: date(2024, 3, 5), time: { hour: 0, minute: 0, second: 0, millisecond: 0 } });
  });

  it("rejects an invalid week start", () => {
    expect(() => startOfWeek(date(2024, 3, 5), 7 as never)).toThrow(RangeError);
  });
});

describe("comparison", () => {
  it("compares by day, not by identity", () => {
    expect(compare(date(2024, 3, 5), date(2024, 3, 5))).toBe(0);
    expect(compare(date(2024, 3, 5), date(2024, 3, 6))).toBe(-1);
    expect(compare(date(2024, 3, 6), date(2024, 3, 5))).toBe(1);
    expect(compare(date(2023, 12, 31), date(2024, 1, 1))).toBe(-1);
    expect(compare(date(2024, 2, 1), date(2024, 1, 31))).toBe(1);
  });

  it("compares days and months", () => {
    expect(isSameDay(date(2024, 3, 5), date(2024, 3, 5))).toBe(true);
    expect(isSameDay(date(2024, 3, 5), date(2024, 3, 6))).toBe(false);
    expect(isSameMonth(date(2024, 3, 1), date(2024, 3, 31))).toBe(true);
    expect(isSameMonth(date(2024, 3, 31), date(2024, 4, 1))).toBe(false);
    expect(isSameMonth(date(2023, 3, 31), date(2024, 3, 1))).toBe(false);
  });

  it("picks extremes from an array or from arguments", () => {
    const dates = [date(2024, 3, 5), date(2022, 12, 31), date(2025, 1, 1)];
    expect(min(dates)).toEqual(date(2022, 12, 31));
    expect(max(dates)).toEqual(date(2025, 1, 1));
    expect(min(date(2024, 3, 5), date(2024, 3, 4))).toEqual(date(2024, 3, 4));
    expect(max(date(2024, 3, 5), date(2024, 3, 6))).toEqual(date(2024, 3, 6));
    expect(() => min([])).toThrow(RangeError);
    expect(() => max([])).toThrow(RangeError);
  });
});

describe("spans", () => {
  it("enumerates days inclusively", () => {
    const days = eachDay(date(2024, 3, 1), date(2024, 3, 5));
    expect(days).toHaveLength(5);
    expect(days[0]).toEqual(date(2024, 3, 1));
    expect(days[4]).toEqual(date(2024, 3, 5));
    expect(eachDay(date(2024, 3, 5), date(2024, 3, 5))).toEqual([date(2024, 3, 5)]);
    expect(eachDay(date(2024, 3, 5), date(2024, 3, 1))).toEqual([]);
  });

  it("caps very long spans and says so", () => {
    expect(() => eachDay(date(2000, 1, 1), date(2100, 1, 1))).toThrow(RangeError);
    const first = date(2000, 1, 1);
    expect(eachDay(first, addDays(first, MAX_RANGE_DAYS - 1))).toHaveLength(MAX_RANGE_DAYS);
    expect(() => eachDay(first, addDays(first, MAX_RANGE_DAYS))).toThrow(RangeError);
  });

  it("measures signed differences", () => {
    expect(differenceInDays(date(2024, 3, 1), date(2024, 3, 4))).toBe(3);
    expect(differenceInDays(date(2024, 3, 4), date(2024, 3, 1))).toBe(-3);
    expect(differenceInDays(date(2024, 3, 4), date(2024, 3, 4))).toBe(0);
    expect(differenceInDays(date(2023, 12, 31), date(2024, 1, 1))).toBe(1);
  });

  it("does not mutate its inputs", () => {
    const input = date(2024, 3, 5);
    addDays(input, 3);
    addMonths(input, 3);
    startOfMonth(input);
    endOfMonth(input);
    startOfWeek(input, 0);
    expect(input).toEqual(date(2024, 3, 5));
  });
});
