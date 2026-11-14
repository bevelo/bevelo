import { describe, expect, it } from "vite-plus/test";
import {
  clampRange,
  eachDayInRange,
  intersectRanges,
  mergeRanges,
  normalizeRange,
  rangeContains,
  rangeLength,
  rangesOverlap,
} from "../src/index";
import type { CivilDate, DateRange } from "../src/index";

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });
const range = (start: CivilDate, end: CivilDate): DateRange => ({ start, end });

describe("normalizeRange", () => {
  it("orders reversed endpoints without mutating the input", () => {
    const reversed = range(date(2024, 3, 10), date(2024, 3, 1));
    expect(normalizeRange(reversed)).toEqual(range(date(2024, 3, 1), date(2024, 3, 10)));
    expect(reversed.start).toEqual(date(2024, 3, 10));
    expect(normalizeRange(range(date(2024, 3, 1), date(2024, 3, 1)))).toEqual(
      range(date(2024, 3, 1), date(2024, 3, 1)),
    );
  });
});

describe("containment and overlap", () => {
  const march = range(date(2024, 3, 5), date(2024, 3, 10));

  it("includes both endpoints", () => {
    expect(rangeContains(march, date(2024, 3, 5))).toBe(true);
    expect(rangeContains(march, date(2024, 3, 7))).toBe(true);
    expect(rangeContains(march, date(2024, 3, 10))).toBe(true);
    expect(rangeContains(march, date(2024, 3, 4))).toBe(false);
    expect(rangeContains(march, date(2024, 3, 11))).toBe(false);
    expect(rangeContains(range(date(2024, 3, 10), date(2024, 3, 5)), date(2024, 3, 5))).toBe(true);
  });

  it("detects shared days", () => {
    expect(rangesOverlap(march, range(date(2024, 3, 10), date(2024, 3, 15)))).toBe(true);
    expect(rangesOverlap(march, range(date(2024, 3, 1), date(2024, 3, 5)))).toBe(true);
    expect(rangesOverlap(march, range(date(2024, 3, 6), date(2024, 3, 7)))).toBe(true);
    expect(rangesOverlap(march, range(date(2024, 3, 11), date(2024, 3, 15)))).toBe(false);
    expect(rangesOverlap(march, range(date(2024, 3, 1), date(2024, 3, 4)))).toBe(false);
  });

  it("intersects or reports no common days", () => {
    expect(intersectRanges(march, range(date(2024, 3, 8), date(2024, 3, 12)))).toEqual(
      range(date(2024, 3, 8), date(2024, 3, 10)),
    );
    expect(intersectRanges(march, range(date(2024, 3, 6), date(2024, 3, 7)))).toEqual(
      range(date(2024, 3, 6), date(2024, 3, 7)),
    );
    expect(intersectRanges(march, range(date(2024, 3, 11), date(2024, 3, 12)))).toBeUndefined();
    expect(intersectRanges(march, range(date(2024, 3, 10), date(2024, 3, 10)))).toEqual(
      range(date(2024, 3, 10), date(2024, 3, 10)),
    );
  });
});

describe("mergeRanges", () => {
  it("coalesces overlapping, nested and adjacent ranges", () => {
    const merged = mergeRanges([
      range(date(2024, 3, 10), date(2024, 3, 12)),
      range(date(2024, 3, 1), date(2024, 3, 5)),
      range(date(2024, 3, 6), date(2024, 3, 8)),
      range(date(2024, 3, 4), date(2024, 3, 11)),
    ]);
    expect(merged).toEqual([range(date(2024, 3, 1), date(2024, 3, 12))]);
  });

  it("keeps a real gap, closes the adjacent day, and normalizes entries", () => {
    const gap = mergeRanges([
      range(date(2024, 3, 6), date(2024, 3, 7)),
      range(date(2024, 3, 1), date(2024, 3, 4)),
    ]);
    expect(gap).toEqual([
      range(date(2024, 3, 1), date(2024, 3, 4)),
      range(date(2024, 3, 6), date(2024, 3, 7)),
    ]);
    const adjacent = mergeRanges([
      range(date(2024, 3, 5), date(2024, 3, 7)),
      range(date(2024, 3, 1), date(2024, 3, 4)),
    ]);
    expect(adjacent).toEqual([range(date(2024, 3, 1), date(2024, 3, 7))]);
    expect(mergeRanges([range(date(2024, 3, 10), date(2024, 3, 1))])).toEqual([
      range(date(2024, 3, 1), date(2024, 3, 10)),
    ]);
    expect(mergeRanges([])).toEqual([]);
  });

  it("does not mutate the input array or its ranges", () => {
    const original = [range(date(2024, 3, 5), date(2024, 3, 7))];
    const merged = mergeRanges(original);
    expect(original).toEqual([range(date(2024, 3, 5), date(2024, 3, 7))]);
    expect(merged[0]).not.toBe(original[0]);
  });
});

describe("clampRange and lengths", () => {
  it("clips a selection to the allowed window", () => {
    const window = range(date(2024, 3, 5), date(2024, 3, 10));
    expect(clampRange(range(date(2024, 3, 1), date(2024, 3, 7)), window)).toEqual(
      range(date(2024, 3, 5), date(2024, 3, 7)),
    );
    expect(clampRange(range(date(2024, 3, 8), date(2024, 3, 20)), window)).toEqual(
      range(date(2024, 3, 8), date(2024, 3, 10)),
    );
    expect(clampRange(range(date(2024, 3, 1), date(2024, 3, 4)), window)).toBeUndefined();
  });

  it("counts days inclusively", () => {
    expect(rangeLength(range(date(2024, 3, 5), date(2024, 3, 10)))).toBe(6);
    expect(rangeLength(range(date(2024, 3, 5), date(2024, 3, 5)))).toBe(1);
    expect(rangeLength(range(date(2024, 3, 10), date(2024, 3, 5)))).toBe(6);
    expect(rangeLength(range(date(2023, 12, 31), date(2024, 1, 1)))).toBe(2);
  });

  it("enumerates a range's days", () => {
    const days = eachDayInRange(range(date(2024, 3, 5), date(2024, 3, 7)));
    expect(days).toHaveLength(3);
    expect(days[0]).toEqual(date(2024, 3, 5));
    expect(days[2]).toEqual(date(2024, 3, 7));
    expect(eachDayInRange(range(date(2024, 3, 7), date(2024, 3, 5)))).toHaveLength(3);
  });
});
