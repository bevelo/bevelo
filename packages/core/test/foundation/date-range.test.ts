import { describe, expect, it } from "vite-plus/test";
import { shiftDays } from "../../src/foundation/date/day";
import type { DayKey } from "../../src/foundation/date/day";
import {
  idsInRange,
  mergeDayRanges,
  monthlyOccurrence,
  normalizeDayRange,
  rangeHas,
  runsOfDays,
} from "../../src/foundation/date/range";
import type { DayRange } from "../../src/foundation/date/range";

const date = (year: number, month: number, day: number): DayKey => ({ year, month, day });
const range = (start: DayKey, end: DayKey): DayRange => ({ start, end });
const idOf = (day: DayKey): string =>
  String(day.year).padStart(4, "0") +
  "-" +
  String(day.month).padStart(2, "0") +
  "-" +
  String(day.day).padStart(2, "0");
const rangeOf = (list: readonly DayRange[]): string[] =>
  list.map((item) => idOf(item.start) + ".." + idOf(item.end));

describe("day ranges", () => {
  it("orders a range a drag produced backwards", () => {
    const dragged = range(date(2024, 3, 20), date(2024, 3, 10));
    expect(normalizeDayRange(dragged)).toEqual(range(date(2024, 3, 10), date(2024, 3, 20)));
    // The dragging range is still the caller's value.
    expect(dragged).toEqual(range(date(2024, 3, 20), date(2024, 3, 10)));
    const ordered = normalizeDayRange(range(date(2024, 3, 1), date(2024, 3, 2)));
    expect(ordered).not.toBe(dragged);
  });

  it("names both endpoints as inside", () => {
    const days = range(date(2024, 3, 10), date(2024, 3, 12));
    expect(rangeHas(days, date(2024, 3, 10))).toBe(true);
    expect(rangeHas(days, date(2024, 3, 11))).toBe(true);
    expect(rangeHas(days, date(2024, 3, 12))).toBe(true);
    expect(rangeHas(days, date(2024, 3, 9))).toBe(false);
    expect(rangeHas(days, date(2024, 3, 13))).toBe(false);
    expect(rangeHas(range(date(2024, 3, 12), date(2024, 3, 10)), date(2024, 3, 11))).toBe(true);
    expect(rangeHas(range(date(2024, 3, 5), date(2024, 3, 5)), date(2024, 3, 5))).toBe(true);
  });

  it("collects the ids in a range in the caller's order", () => {
    const items = [
      { id: "c", day: date(2024, 3, 12) },
      { id: "a", day: date(2024, 3, 10) },
      { id: "b", day: date(2024, 3, 11) },
      { id: "outside", day: date(2024, 3, 20) },
      { id: "a", day: date(2024, 3, 10) },
    ];
    expect(idsInRange(items, range(date(2024, 3, 10), date(2024, 3, 12)))).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(idsInRange([], range(date(2024, 3, 10), date(2024, 3, 12)))).toEqual([]);
    expect(
      idsInRange(items, range(date(2024, 3, 12), date(2024, 3, 10))),
    ).toEqual(["c", "a", "b"]);
    expect(idsInRange(items, range(date(2024, 4, 1), date(2024, 4, 30)))).toEqual([]);
  });

  it("collapses chosen days into runs", () => {
    expect(runsOfDays([])).toEqual([]);
    expect(runsOfDays([date(2024, 3, 5)])).toEqual([range(date(2024, 3, 5), date(2024, 3, 5))]);
    expect(rangeOf(runsOfDays([
      date(2024, 3, 7),
      date(2024, 3, 5),
      date(2024, 3, 6),
      date(2024, 3, 6),
      date(2024, 3, 9),
    ]))).toEqual(["2024-03-05..2024-03-07", "2024-03-09..2024-03-09"]);
  });

  it("merges days across month and year boundaries", () => {
    expect(rangeOf(runsOfDays([date(2024, 1, 31), date(2024, 2, 1)]))).toEqual([
      "2024-01-31..2024-02-01",
    ]);
    expect(rangeOf(runsOfDays([date(2024, 12, 31), date(2025, 1, 1)]))).toEqual([
      "2024-12-31..2025-01-01",
    ]);
    expect(rangeOf(runsOfDays([date(2024, 2, 28), date(2024, 2, 29), date(2024, 3, 1)]))).toEqual([
      "2024-02-28..2024-03-01",
    ]);
  });

  it("bridges a hole only when the caller allows one", () => {
    const days = [date(2024, 3, 1), date(2024, 3, 2), date(2024, 3, 4)];
    expect(rangeOf(runsOfDays(days))).toEqual([
      "2024-03-01..2024-03-02",
      "2024-03-04..2024-03-04",
    ]);
    expect(rangeOf(runsOfDays(days, { maxGap: 1 }))).toEqual(["2024-03-01..2024-03-04"]);
    expect(rangeOf(runsOfDays(days, { maxGap: -3 }))).toEqual([
      "2024-03-01..2024-03-02",
      "2024-03-04..2024-03-04",
    ]);
    expect(rangeOf(runsOfDays(days, { maxGap: Number.NaN }))).toEqual([
      "2024-03-01..2024-03-02",
      "2024-03-04..2024-03-04",
    ]);
    expect(rangeOf(runsOfDays([date(2024, 3, 1), date(2024, 3, 3)], { maxGap: 1.9 }))).toEqual([
      "2024-03-01..2024-03-03",
    ]);
  });

  it("merges ranges a component already holds", () => {
    const list = [
      range(date(2024, 3, 10), date(2024, 3, 12)),
      range(date(2024, 3, 1), date(2024, 3, 5)),
      range(date(2024, 3, 6), date(2024, 3, 7)),
      range(date(2024, 3, 20), date(2024, 3, 21)),
    ];
    expect(rangeOf(mergeDayRanges(list))).toEqual([
      "2024-03-01..2024-03-07",
      "2024-03-10..2024-03-12",
      "2024-03-20..2024-03-21",
    ]);
    expect(rangeOf(mergeDayRanges(list, { maxGap: 2 }))).toEqual([
      "2024-03-01..2024-03-12",
      "2024-03-20..2024-03-21",
    ]);
    expect(mergeDayRanges([])).toEqual([]);
  });

  it("keeps the caller's ranges when it merges", () => {
    const first = range(date(2024, 3, 1), date(2024, 3, 3));
    const second = range(date(2024, 3, 2), date(2024, 3, 8));
    const merged = mergeDayRanges([first, second]);
    expect(rangeOf(merged)).toEqual(["2024-03-01..2024-03-08"]);
    expect(first).toEqual(range(date(2024, 3, 1), date(2024, 3, 3)));
    expect(second).toEqual(range(date(2024, 3, 2), date(2024, 3, 8)));
    expect(merged[0]).not.toBe(first);
  });

  it("merges a reversed range like an ordered one", () => {
    expect(
      rangeOf(mergeDayRanges([range(date(2024, 3, 8), date(2024, 3, 2))])),
    ).toEqual(["2024-03-02..2024-03-08"]);
  });
});

describe("monthly occurrence", () => {
  it("repeats a day-of-month span in the target month", () => {
    const span = range(date(2024, 1, 15), date(2024, 1, 31));
    expect(monthlyOccurrence(span, date(2024, 2, 1))).toEqual(
      range(date(2024, 2, 15), date(2024, 2, 29)),
    );
    expect(monthlyOccurrence(span, date(2024, 4, 10))).toEqual(
      range(date(2024, 4, 15), date(2024, 4, 30)),
    );
    expect(monthlyOccurrence(span, date(2024, 1, 20))).toEqual(
      range(date(2024, 1, 15), date(2024, 1, 31)),
    );
  });

  it("clamps the end in a short month by default", () => {
    const span = range(date(2024, 1, 15), date(2024, 1, 31));
    expect(monthlyOccurrence(span, date(2023, 2, 1))).toEqual(
      range(date(2023, 2, 15), date(2023, 2, 28)),
    );
  });

  it("clamps a span whose first day is missing, or skips it", () => {
    const span = range(date(2024, 1, 29), date(2024, 1, 31));
    expect(monthlyOccurrence(span, date(2023, 2, 1))).toEqual(
      range(date(2023, 2, 28), date(2023, 2, 28)),
    );
    expect(monthlyOccurrence(span, date(2023, 2, 1), { onShortMonth: "skip" })).toBeUndefined();
    expect(monthlyOccurrence(span, date(2024, 2, 1), { onShortMonth: "skip" })).toEqual(
      range(date(2024, 2, 29), date(2024, 2, 29)),
    );
  });

  it("keeps a one-day span whose day exists", () => {
    expect(monthlyOccurrence(range(date(2024, 1, 31), date(2024, 1, 31)), date(2024, 4, 1))).toEqual(
      range(date(2024, 4, 30), date(2024, 4, 30)),
    );
    expect(
      monthlyOccurrence(range(date(2024, 1, 31), date(2024, 1, 31)), date(2024, 4, 1), {
        onShortMonth: "skip",
      }),
    ).toBeUndefined();
  });

  it("refuses a range that already spans months", () => {
    expect(
      monthlyOccurrence(range(date(2024, 1, 15), date(2024, 3, 20)), date(2024, 2, 1)),
    ).toBeUndefined();
  });

  it("does not mutate the range it reads", () => {
    const span = range(date(2024, 1, 15), date(2024, 1, 20));
    const occurrence = monthlyOccurrence(span, date(2024, 2, 1));
    expect(occurrence).not.toBe(span);
    if (occurrence !== undefined) {
      occurrence.start.day = 1;
    }
    expect(span.start.day).toBe(15);
  });
});