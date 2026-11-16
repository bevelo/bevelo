import { describe, expect, it } from "vite-plus/test";
import { daysInMonth, startOfMonth } from "@ui-kit/date";
import { shiftDays, shiftMonths } from "../../src/foundation/date/day";
import type { DayKey } from "../../src/foundation/date/day";
import {
  ISO_WEEK,
  SATURDAY_WEEK,
  SUNDAY_WEEK,
  weekOf,
  weekStartOf,
  weeksInWeekYear,
} from "../../src/foundation/date/week";
import { monthGrid, weeksInMonth } from "../../src/foundation/date/grid";

const date = (year: number, month: number, day: number): DayKey => ({ year, month, day });
const idOf = (day: DayKey): string =>
  String(day.year).padStart(4, "0") +
  "-" +
  String(day.month).padStart(2, "0") +
  "-" +
  String(day.day).padStart(2, "0");

describe("month grid", () => {
  it("starts on the policy's column and spills into the next month", () => {
    const grid = monthGrid({ month: date(2026, 11, 15), policy: SUNDAY_WEEK });
    // November 1st 2026 is a Sunday, so the month needs no leading blank, and
    // its 30 days leave five slots of December in the last row.
    expect(grid.leading).toBe(0);
    expect(grid.trailing).toBe(5);
    expect(grid.weekCount).toBe(5);
    expect(grid.first).toEqual(date(2026, 11, 1));
    expect(grid.last).toEqual(date(2026, 12, 5));
    expect(grid.weeks[0]?.cells).toHaveLength(7);
  });

  it("starts a Monday grid six days earlier than a Sunday one", () => {
    const sunday = monthGrid({ month: date(2026, 11, 1), policy: SUNDAY_WEEK });
    const iso = monthGrid({ month: date(2026, 11, 1), policy: ISO_WEEK });
    expect(sunday.first).toEqual(date(2026, 11, 1));
    expect(iso.first).toEqual(date(2026, 10, 26));
    expect(iso.leading).toBe(6);
    expect(iso.trailing).toBe(6);
    expect(iso.weekCount).toBe(6);
    expect(iso.last).toEqual(date(2026, 12, 6));
  });

  it("renders a month that fills its rows exactly", () => {
    // February 2026 begins on a Sunday and has 28 days: four full rows, nothing
    // spilling either way.
    const grid = monthGrid({ month: date(2026, 2, 1), policy: SUNDAY_WEEK });
    expect(grid.leading).toBe(0);
    expect(grid.trailing).toBe(0);
    expect(grid.weekCount).toBe(4);
    expect(grid.first).toEqual(date(2026, 2, 1));
    expect(grid.last).toEqual(date(2026, 2, 28));
  });

  it("counts the leading days of a leap February", () => {
    const grid = monthGrid({ month: date(2024, 2, 10), policy: SUNDAY_WEEK });
    expect(grid.leading).toBe(4);
    expect(grid.trailing).toBe(2);
    expect(grid.first).toEqual(date(2024, 1, 28));
    expect(grid.last).toEqual(date(2024, 3, 2));
    expect(grid.weekCount).toBe(5);
  });

  it("is the same grid whichever day of the month it is given", () => {
    const first = monthGrid({ month: date(2026, 11, 1), policy: ISO_WEEK });
    const later = monthGrid({ month: date(2026, 11, 23), policy: ISO_WEEK });
    expect(later.weeks).toEqual(first.weeks);
    expect(later.first).toEqual(first.first);
    expect(later.last).toEqual(first.last);
    expect(later.leading).toBe(first.leading);
    expect(later.trailing).toBe(first.trailing);
  });

  it("numbers each row from the policy, including across the year", () => {
    const iso = monthGrid({ month: date(2024, 1, 1), policy: ISO_WEEK });
    expect(iso.weeks.map((week) => week.weekNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(iso.weeks.every((week) => week.weekYear === 2024)).toBe(true);

    const december = monthGrid({ month: date(2023, 12, 1), policy: SUNDAY_WEEK });
    expect(december.weeks[0]?.weekNumber).toBe(48);
    expect(december.weeks[0]?.weekYear).toBe(2023);
    // The last Sunday-start row of December 2023 is week 1 of 2024.
    expect(december.weeks.at(-1)?.weekNumber).toBe(1);
    expect(december.weeks.at(-1)?.weekYear).toBe(2024);
    expect(december.weeks.at(-1)?.first).toEqual(date(2023, 12, 31));

    const isoDecember = monthGrid({ month: date(2023, 12, 1), policy: ISO_WEEK });
    expect(isoDecember.weeks[0]?.weekNumber).toBe(48);
    expect(isoDecember.weeks.at(-1)?.weekNumber).toBe(52);
    expect(isoDecember.weeks.at(-1)?.weekYear).toBe(2023);
  });

  it("blanks the outside days while keeping their column", () => {
    const grid = monthGrid({
      month: date(2026, 8, 1),
      policy: SUNDAY_WEEK,
      outsideDays: "blank",
    });
    const firstRow = grid.weeks[0];
    expect(firstRow?.cells.slice(0, 6).every((cell) => cell.day === null)).toBe(true);
    expect(firstRow?.cells.every((cell) => !cell.inMonth || cell.day !== null)).toBe(true);
    expect(firstRow?.cells[6]).toEqual({ day: date(2026, 8, 1), inMonth: true });
    // The row still knows the day it starts on, which is what a week number and
    // a "jump to this week" click need.
    expect(firstRow?.first).toEqual(date(2026, 7, 26));
    expect(firstRow?.inMonth).toBe(1);
    // Blank slots never move the following months' days.
    expect(grid.weeks[1]?.cells[0]?.day).toEqual(date(2026, 8, 2));
  });

  it("fills the outside days when asked for dates", () => {
    const grid = monthGrid({ month: date(2026, 8, 1), policy: SUNDAY_WEEK });
    expect(grid.weeks[0]?.cells[0]).toEqual({ day: date(2026, 7, 26), inMonth: false });
    expect(grid.weeks[0]?.cells[6]).toEqual({ day: date(2026, 8, 1), inMonth: true });
    expect(grid.leading + daysInMonth(2026, 8) + grid.trailing).toBe(grid.weekCount * 7);
  });

  it("keeps six rows when the height must not change", () => {
    const auto = monthGrid({ month: date(2026, 2, 1), policy: SUNDAY_WEEK });
    const fixed = monthGrid({ month: date(2026, 2, 1), policy: SUNDAY_WEEK, fixedWeeks: true });
    expect(auto.weekCount).toBe(4);
    expect(fixed.weekCount).toBe(6);
    expect(fixed.leading).toBe(0);
    expect(fixed.trailing).toBe(14);
    expect(fixed.weeks[4]?.cells[0]?.day).toEqual(date(2026, 3, 1));
    // A month that already needs six rows is unchanged by the flag.
    const augustAuto = monthGrid({ month: date(2026, 8, 1), policy: SUNDAY_WEEK });
    const augustFixed = monthGrid({ month: date(2026, 8, 1), policy: SUNDAY_WEEK, fixedWeeks: true });
    expect(augustFixed.weekCount).toBe(6);
    expect(augustFixed.weeks).toEqual(augustAuto.weeks);
  });

  it("builds the same shape for every month of four years and three policies", () => {
    const policies = [SUNDAY_WEEK, ISO_WEEK, SATURDAY_WEEK];
    for (const policy of policies) {
      for (let year = 2024; year <= 2027; year += 1) {
        for (let month = 1; month <= 12; month += 1) {
          const monthStart = startOfMonth(date(year, month, 1));
          const grid = monthGrid({ month: monthStart, policy });
          const length = daysInMonth(year, month);
          expect(grid.leading).toBeGreaterThanOrEqual(0);
          expect(grid.leading).toBeLessThanOrEqual(6);
          expect(grid.leading + length + grid.trailing).toBe(grid.weekCount * 7);
          expect(grid.first).toEqual(weekStartOf(monthStart, policy));
          expect(grid.last).toEqual(shiftDays(grid.first, grid.weekCount * 7 - 1));
          expect(weeksInMonth(monthStart, policy)).toBe(grid.weekCount);
          grid.weeks.forEach((week, row) => {
            expect(week.cells).toHaveLength(7);
            expect(week.first).toEqual(shiftDays(grid.first, row * 7));
            expect(week.cells.filter((cell) => cell.inMonth)).toHaveLength(week.inMonth);
            week.cells.forEach((cell, column) => {
              if (cell.day !== null) {
                expect(cell.day).toEqual(shiftDays(week.first, column));
              }
            });
            const numbered = weekOf(week.first, policy);
            expect(week.weekNumber).toBe(numbered.week);
            expect(week.weekYear).toBe(numbered.year);
            expect(week.weekNumber).toBeLessThanOrEqual(weeksInWeekYear(week.weekYear, policy));
          });
        }
      }
    }
  });

  it("counts the weeks without building the cells", () => {
    expect(weeksInMonth(date(2026, 2, 3), SUNDAY_WEEK)).toBe(4);
    expect(weeksInMonth(date(2026, 8, 3), SUNDAY_WEEK)).toBe(6);
    expect(weeksInMonth(date(2026, 11, 3), SUNDAY_WEEK)).toBe(5);
    expect(weeksInMonth(date(2023, 12, 3), SUNDAY_WEEK)).toBe(6);
  });

  it("defaults to a Sunday column with the outside days shown", () => {
    const implicit = monthGrid({ month: date(2026, 8, 1) });
    const explicit = monthGrid({ month: date(2026, 8, 1), policy: SUNDAY_WEEK });
    expect(implicit.weeks).toEqual(explicit.weeks);
    expect(implicit.first).toEqual(date(2026, 7, 26));
    expect(implicit.weeks[0]?.cells[0]).toEqual({ day: date(2026, 7, 26), inMonth: false });
  });

  it("renders a month at the edge of the calendar", () => {
    const grid = monthGrid({ month: date(9999, 12, 1), policy: SUNDAY_WEEK });
    expect(grid.weeks.every((week) => week.cells.every((cell) => cell.day !== null))).toBe(true);
    expect(() => monthGrid({ month: date(9999, 12, 1), policy: ISO_WEEK })).not.toThrow();
  });

  it("moves a grid month by month without losing a day", () => {
    let month = date(2024, 1, 1);
    const seen = new Set<string>();
    for (let index = 0; index < 24; index += 1) {
      const grid = monthGrid({ month, policy: ISO_WEEK });
      for (const week of grid.weeks) {
        for (const cell of week.cells) {
          if (cell.inMonth && cell.day !== null) {
            seen.add(idOf(cell.day));
          }
        }
      }
      month = shiftMonths(month, 1);
    }
    expect(seen.size).toBe(366 + 365);
  });
});