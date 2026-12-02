// Conformance suite for @bevelo/date.
//
// docs/LIBRARY-PARITY.md §3.2: one function per domain that any implementation —
// this package, or an adapter over date-fns — must pass, so "can we swap it?" is
// an executable answer. Each test pins a documented contract line (module JSDoc or
// SPEC.md), never an internal helper, a private constant or incidental numbers.
import { describe, expect, it } from "vite-plus/test";
import type { CivilDate } from "../src/index";
type DateApi = typeof import("../src/index");
const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });
// Eras, leap years and both signs of year numbering: a round-trip bug in an edge
// case has somewhere to hide, and this sample is where it must not.
const sample: readonly CivilDate[] = [
  date(1970, 1, 1), date(2000, 2, 29), date(2024, 3, 5), date(2023, 12, 31),
  date(1900, 3, 1), date(2100, 2, 28), date(1, 1, 1), date(-1, 12, 31)];

export function runDateConformance(api: DateApi): void {
  describe("date: epoch day", () => {
    // toEpochDay: whole days from 1970-01-01, negative before the epoch.
    it("pins 1970-01-01 to day 0 and counts from there", () => {
      expect(api.toEpochDay(date(1970, 1, 1))).toBe(0);
      expect(api.toEpochDay(date(1969, 12, 31))).toBe(-1);
      expect(api.toEpochDay(date(2000, 1, 1))).toBe(10957);
    });
    // fromEpochDay is documented as toEpochDay's inverse for every nameable day.
    it("round trips toEpochDay -> fromEpochDay over the sample", () => {
      for (const value of sample) expect(api.fromEpochDay(api.toEpochDay(value))).toEqual(value);
      expect(api.fromEpochDay(0)).toEqual(date(1970, 1, 1));
      expect(() => api.fromEpochDay(1.5)).toThrow(RangeError);
      expect(() => api.fromEpochDay(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
    });
  });
  describe("date: month-end clamping", () => {
    // addMonths: "the same day of the next month, or the last day of that month if
    // it is shorter" — not Date.setMonth's overflow into March.
    it("addMonths and addYears clamp to the month end", () => {
      expect(api.addMonths(date(2024, 1, 31), 1)).toEqual(date(2024, 2, 29));
      expect(api.addMonths(date(2023, 1, 31), 1)).toEqual(date(2023, 2, 28));
      expect(api.addMonths(date(2024, 3, 31), -1)).toEqual(date(2024, 2, 29));
      expect(api.addMonths(date(2024, 1, 15), 1)).toEqual(date(2024, 2, 15));
      expect(api.addMonths(date(2024, 12, 31), 1)).toEqual(date(2025, 1, 31));
      expect(api.addYears(date(2024, 2, 29), 1)).toEqual(date(2025, 2, 28));
      expect(api.addYears(date(2024, 2, 29), 4)).toEqual(date(2028, 2, 29));
    });
    // addDays: epoch-day arithmetic, so no month or leap-year special cases.
    it("addDays crosses boundaries and rejects fractional counts", () => {
      expect(api.addDays(date(2024, 2, 28), 1)).toEqual(date(2024, 2, 29));
      expect(api.addDays(date(2024, 12, 31), 1)).toEqual(date(2025, 1, 1));
      expect(api.addDays(date(2024, 1, 1), -1)).toEqual(date(2023, 12, 31));
      expect(() => api.addDays(date(2024, 1, 31), 1.5)).toThrow(RangeError);
      expect(() => api.addMonths(date(2024, 1, 31), 0.5)).toThrow(RangeError);
    });
  });
  describe("date: month grid", () => {
    // Default showOutsideDays: true gives seven cells per row, 4..6 rows, contiguous.
    it("gives every row seven contiguous, in-month cells", () => {
      const months = [date(2021, 2, 1), date(2024, 2, 1), date(2023, 1, 1), date(2024, 6, 1)];
      for (const month of months) {
        for (const weekStartsOn of [0, 1, 6] as const) {
          const grid = api.generateMonthGrid({ month, weekStartsOn });
          expect(grid.length).toBeGreaterThanOrEqual(4);
          expect(grid.length).toBeLessThanOrEqual(6);
          for (const row of grid) expect(row).toHaveLength(7);
          const cells = grid.flat();
          expect(api.dayOfWeek(cells[0]!.date)).toBe(weekStartsOn);
          for (let index = 1; index < cells.length; index += 1) {
            expect(api.toEpochDay(cells[index]!.date)).toBe(api.toEpochDay(cells[index - 1]!.date) + 1);
          }
          expect(cells.filter((cell) => cell.inMonth)).toHaveLength(api.daysInMonth(month.year, month.month));
        }
      }
      expect(() => api.generateMonthGrid({ month: date(2024, 1, 1), weekStartsOn: 9 as never })).toThrow(RangeError);
    });
  });
  describe("date: ISO weeks", () => {
    // ISO-8601: Monday weeks, week 1 holds January 4, 53-week years are the Thursday rule.
    it("matches known week numbers and 52/53-week years", () => {
      const cases: ReadonlyArray<readonly [CivilDate, number, number]> = [
        [date(2021, 1, 1), 2020, 53], [date(2021, 1, 4), 2021, 1], [date(2020, 12, 31), 2020, 53],
        [date(2019, 12, 30), 2020, 1], [date(2015, 12, 31), 2015, 53], [date(2024, 3, 5), 2024, 10],
      ];
      for (const [input, year, week] of cases) expect(api.isoWeek(input)).toEqual({ year, week });
      expect(api.isoWeeksInYear(2015)).toBe(53);
      expect(api.isoWeeksInYear(2016)).toBe(52);
      expect(api.isoWeeksInYear(2020)).toBe(53);
    });
  });
  describe("date: inclusive ranges", () => {
    // Every range function normalizes a reversed input first, and rangeLength
    // includes both endpoints.
    it("normalizes reversed input without mutating it", () => {
      const reversed = { start: date(2024, 3, 5), end: date(2024, 3, 1) };
      expect(api.normalizeRange(reversed)).toEqual({ start: date(2024, 3, 1), end: date(2024, 3, 5) });
      expect(reversed.start).toEqual(date(2024, 3, 5));
      expect(api.rangeLength(reversed)).toBe(5);
    });
    // mergeRanges coalesces overlapping *and adjacent* ranges; touching is not
    // overlap, and a disjoint intersect is undefined rather than an empty range.
    it("merges adjacent/overlapping ranges and separates touching ones", () => {
      const merged = api.mergeRanges([
        { start: date(2024, 1, 1), end: date(2024, 1, 5) },
        { start: date(2024, 1, 6), end: date(2024, 1, 10) },
        { start: date(2024, 1, 4), end: date(2024, 1, 7) },
        { start: date(2024, 2, 1), end: date(2024, 2, 2) },
      ]);
      expect(merged).toEqual([
        { start: date(2024, 1, 1), end: date(2024, 1, 10) },
        { start: date(2024, 2, 1), end: date(2024, 2, 2) },
      ]);
      const first = { start: date(2024, 1, 1), end: date(2024, 1, 5) };
      const next = { start: date(2024, 1, 6), end: date(2024, 1, 9) };
      expect(api.rangesOverlap(first, next)).toBe(false);
      expect(api.intersectRanges(first, next)).toBeUndefined();
      const overlap = { start: date(2024, 1, 4), end: date(2024, 1, 8) };
      expect(api.rangesOverlap(first, overlap)).toBe(true);
      expect(api.intersectRanges(first, overlap)).toEqual({ start: date(2024, 1, 4), end: date(2024, 1, 5) });
      expect(api.rangeContains(first, date(2024, 1, 1))).toBe(true);
      expect(api.rangeContains(first, date(2024, 1, 6))).toBe(false);
    });
  });
  describe("date: ISO format and parse", () => {
    // formatISODate and parseDate round trip, including the expanded years
    // ("+010000") documented for dates outside 0..9999.
    it("round trips ISO, including expanded years", () => {
      for (const value of sample) expect(api.parseDate(api.formatISODate(value))).toEqual(value);
      expect(api.formatISODate(date(2024, 3, 5))).toBe("2024-03-05");
      expect(api.formatISODate(date(10000, 1, 1))).toBe("+010000-01-01");
      expect(api.parseDate("+010000-01-01")).toEqual(date(10000, 1, 1));
      expect(api.parseDate("-000001-12-31")).toEqual(date(-1, 12, 31));
    });
    // "Undefined is the contract rather than an exception" when parsing (never a throw).
    it("documents invalid input: undefined when parsing, RangeError when computing", () => {
      for (const input of ["", "   ", "not a date", "2024-02-30", "2024-13-01", "2024-3-5", "24-03-05"]) {
        expect(api.parseDate(input)).toBeUndefined();
      }
      const invalid = date(2024, 2, 30);
      expect(api.isValidDate(invalid)).toBe(false);
      expect(() => api.addDays(invalid, 1)).toThrow(RangeError);
      expect(() => api.formatISODate(invalid)).toThrow(RangeError);
      expect(() => api.daysInMonth(2024, 0)).toThrow(RangeError);
      expect(() => api.min([])).toThrow(RangeError);
    });
    // eachDay: a reversed range is an empty selection; an over-long span throws
    // rather than allocating without bound (MAX_RANGE_DAYS).
    it("bounds day enumeration", () => {
      expect(api.eachDay(date(2024, 1, 5), date(2024, 1, 1))).toEqual([]);
      expect(() => api.eachDay(date(1970, 1, 1), date(2024, 1, 1))).toThrow(RangeError);
    });
  });
}
