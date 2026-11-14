import { describe, expect, it } from "vite-plus/test";
import {
  dayOfWeek,
  daysInMonth,
  endOfMonth,
  endOfWeek,
  generateMonthGrid,
  generateYear,
  isoWeek,
  isoWeeksInYear,
  startOfMonth,
  startOfWeek,
  toEpochDay,
  weekdayNames,
} from "../src/index";
import type { CivilDate, Weekday } from "../src/index";

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

describe("generateMonthGrid", () => {
  it("emits 4 to 6 deterministic seven-column weeks", () => {
    const failures: string[] = [];
    for (let year = 1900; year <= 2100; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        for (const weekStartsOn of [0, 1, 6] as const) {
          const grid = generateMonthGrid({ month: date(year, month, 1), weekStartsOn });
          const label = `${year}-${month} (weekStartsOn ${weekStartsOn})`;
          if (grid.length < 4 || grid.length > 6) {
            failures.push(`${label}: ${grid.length} weeks`);
          }
          if (!grid.every((week) => week.length === 7)) {
            failures.push(`${label}: row width`);
          }
          const first = grid[0]?.[0]?.date;
          if (first === undefined || toEpochDay(first) !== toEpochDay(startOfWeek(startOfMonth(date(year, month, 1)), weekStartsOn))) {
            failures.push(`${label}: first cell`);
          }
          const last = grid[grid.length - 1]?.[6]?.date;
          if (last === undefined || toEpochDay(last) !== toEpochDay(endOfWeek(endOfMonth(date(year, month, 1)), weekStartsOn))) {
            failures.push(`${label}: last cell`);
          }
          const inMonth = grid.flat().filter((cell) => cell.inMonth).length;
          if (inMonth !== daysInMonth(year, month)) {
            failures.push(`${label}: ${inMonth} in-month cells`);
          }
          let previous: number | undefined;
          for (const cell of grid.flat()) {
            const day = toEpochDay(cell.date);
            if (previous !== undefined && day !== previous + 1) {
              failures.push(`${label}: non-contiguous days`);
            }
            previous = day;
            const expectedInMonth = cell.date.year === year && cell.date.month === month;
            if (cell.inMonth !== expectedInMonth) {
              failures.push(`${label}: inMonth flag`);
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("aligns the grid to the requested week start", () => {
    const mondayGrid = generateMonthGrid({ month: date(2021, 2, 15), weekStartsOn: 1 });
    expect(mondayGrid).toHaveLength(4);
    expect(mondayGrid[0]?.[0]?.date).toEqual(date(2021, 2, 1));
    expect(mondayGrid[3]?.[6]?.date).toEqual(date(2021, 2, 28));
    expect(mondayGrid.flat().every((cell) => cell.inMonth)).toBe(true);
  });

  it("includes outside days by default", () => {
    const grid = generateMonthGrid({ month: date(2024, 2, 10), weekStartsOn: 0 });
    expect(grid).toHaveLength(5);
    expect(grid[0]?.[0]?.date).toEqual(date(2024, 1, 28));
    expect(grid[0]?.[0]?.inMonth).toBe(false);
    expect(grid[0]?.[4]?.date).toEqual(date(2024, 2, 1));
    expect(grid[0]?.[4]?.inMonth).toBe(true);
    expect(grid[4]?.[6]?.date).toEqual(date(2024, 3, 2));
    expect(grid[4]?.[6]?.inMonth).toBe(false);
  });

  it("clips outside days instead of inventing placeholder dates", () => {
    const grid = generateMonthGrid({ month: date(2024, 2, 10), weekStartsOn: 0, showOutsideDays: false });
    expect(grid.every((week) => week.every((cell) => cell.inMonth))).toBe(true);
    expect(grid.flat().map((cell) => toEpochDay(cell.date))).toEqual(
      Array.from({ length: 29 }, (_, index) => toEpochDay(date(2024, 2, 1)) + index),
    );
    expect(grid[0]?.length).toBe(3);
    expect(grid[grid.length - 1]?.length).toBe(5);
  });

  it("is deterministic", () => {
    const options = { month: date(2024, 2, 10), weekStartsOn: 1 as Weekday, showOutsideDays: true };
    expect(generateMonthGrid(options)).toEqual(generateMonthGrid(options));
  });

  it("rejects an invalid month", () => {
    expect(() => generateMonthGrid({ month: date(2024, 13, 1) })).toThrow(RangeError);
    expect(() => generateMonthGrid({ month: date(2024, 1, 1), weekStartsOn: 9 as never })).toThrow(RangeError);
  });
});

describe("generateYear", () => {
  it("summarizes twelve months", () => {
    const leap = generateYear(2024);
    expect(leap).toHaveLength(12);
    expect(leap.map((entry) => entry.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(leap[1]).toEqual({ month: 2, days: 29 });
    expect(leap.reduce((total, entry) => total + entry.days, 0)).toBe(366);
    const common = generateYear(2023);
    expect(common[1]).toEqual({ month: 2, days: 28 });
    expect(common.reduce((total, entry) => total + entry.days, 0)).toBe(365);
  });
});

describe("ISO weeks", () => {
  it("matches known week numbers", () => {
    const cases: readonly [CivilDate, { year: number; week: number }][] = [
      [date(2021, 1, 1), { year: 2020, week: 53 }],
      [date(2021, 1, 3), { year: 2020, week: 53 }],
      [date(2021, 1, 4), { year: 2021, week: 1 }],
      [date(2020, 12, 31), { year: 2020, week: 53 }],
      [date(2019, 12, 30), { year: 2020, week: 1 }],
      [date(2019, 12, 29), { year: 2019, week: 52 }],
      [date(2015, 12, 31), { year: 2015, week: 53 }],
      [date(2016, 1, 1), { year: 2015, week: 53 }],
      [date(2016, 1, 4), { year: 2016, week: 1 }],
      [date(2024, 3, 5), { year: 2024, week: 10 }],
      [date(2024, 12, 30), { year: 2025, week: 1 }],
    ];
    for (const [input, expected] of cases) {
      expect(isoWeek(input)).toEqual(expected);
    }
    // ISO weekday and week agree: the week with number 1 contains January 4.
    expect(dayOfWeek(date(2021, 1, 4))).toBe(1);
    expect(isoWeek(date(2021, 1, 4))).toEqual({ year: 2021, week: 1 });
  });

  it("knows 52-week and 53-week years", () => {
    expect(isoWeeksInYear(2015)).toBe(53);
    expect(isoWeeksInYear(2016)).toBe(52);
    expect(isoWeeksInYear(2020)).toBe(53);
    expect(isoWeeksInYear(2021)).toBe(52);
    expect(isoWeeksInYear(2024)).toBe(52);
    expect(isoWeeksInYear(2026)).toBe(53);
    expect(isoWeeksInYear(2100)).toBe(52);
  });
});

describe("weekdayNames", () => {
  it("returns seven localized names from the requested first day", () => {
    expect(weekdayNames("en-US", 0)).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    expect(weekdayNames("en-US", 1)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(weekdayNames("en-US", 6)).toEqual(["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]);
    expect(weekdayNames("en-US", 0)).toHaveLength(7);
    expect(() => weekdayNames("en-US", 7 as never)).toThrow(RangeError);
  });

  it("falls back to English when the locale is malformed", () => {
    // Intl throws RangeError for a structurally invalid tag; a calendar should
    // keep rendering rather than crash over a stored preference.
    const names = weekdayNames("not a locale!", 0);
    expect(names).toHaveLength(7);
    expect(names[0]).toBe("Sun");
  });
});
