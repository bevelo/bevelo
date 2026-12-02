// What a day press does in each calendar mode, and the marks and labels every
// adapter renders from the same helpers.

import { describe, expect, it } from "vite-plus/test";
import {
  calendarDayMarks,
  calendarHeadingText,
  calendarMonthWeeks,
  calendarSelection,
  calendarStepBounds,
  calendarWeekdayLabels,
  datePlaceholder,
  longDateText,
  matchesDate,
  selectCalendarDay,
  toCivilDate,
} from "../src/primitives/calendar-selection";

const d = (year: number, month: number, day: number) => ({ year, month, day });

describe("calendar selection", () => {
  it("reads every value shape in its mode", () => {
    expect([...calendarSelection("2026-10-12", "single").selected]).toEqual(["2026-10-12"]);
    expect(calendarSelection(["2026-10-16", "2026-10-12"], "range")).toMatchObject({
      start: "2026-10-12",
      end: "2026-10-16",
    });
    expect(calendarSelection({ start: d(2026, 10, 1) }, "range")).toMatchObject({ start: "2026-10-01" });
    expect([...calendarSelection(["2026-10-01", "2026-10-03"], "multiple").selected]).toEqual([
      "2026-10-01",
      "2026-10-03",
    ]);
    expect(calendarSelection(null, "single").selected.size).toBe(0);
  });

  it("toggles single and multiple days", () => {
    const single = calendarSelection("2026-10-12", "single");
    expect(selectCalendarDay(single, d(2026, 10, 13), { mode: "single" })).toEqual({ value: "2026-10-13" });
    expect(selectCalendarDay(single, d(2026, 10, 12), { mode: "single" })).toEqual({ value: "2026-10-12" });
    expect(selectCalendarDay(single, d(2026, 10, 12), { mode: "single", deselectable: true })).toEqual({
      value: undefined,
    });
    const multiple = calendarSelection(["2026-10-01"], "multiple");
    expect(selectCalendarDay(multiple, d(2026, 10, 2), { mode: "multiple" })).toEqual({
      value: ["2026-10-01", "2026-10-02"],
    });
    expect(selectCalendarDay(multiple, d(2026, 10, 1), { mode: "multiple" })).toEqual({ value: [] });
  });

  it("opens, closes, restarts and refuses ranges", () => {
    const empty = calendarSelection(undefined, "range");
    expect(selectCalendarDay(empty, d(2026, 10, 12), { mode: "range" })).toEqual({ value: ["2026-10-12"] });
    const open = calendarSelection(["2026-10-12"], "range");
    expect(selectCalendarDay(open, d(2026, 10, 9), { mode: "range" })).toEqual({
      value: ["2026-10-09", "2026-10-12"],
    });
    const weekend = (date: { year: number; month: number; day: number }) =>
      matchesDate(date, { weekday: [0, 6] });
    expect(
      selectCalendarDay(open, d(2026, 10, 20), { mode: "range", isUnavailable: weekend }),
    ).toEqual({ value: ["2026-10-20"] });
    expect(
      selectCalendarDay(open, d(2026, 10, 20), { mode: "range", isUnavailable: weekend, allowUnavailable: true }),
    ).toEqual({ value: ["2026-10-12", "2026-10-20"] });
    expect(selectCalendarDay(open, d(2026, 10, 13), { mode: "range", minDays: 3 })).toBeUndefined();
    expect(selectCalendarDay(open, d(2026, 10, 30), { mode: "range", maxDays: 7 })).toBeUndefined();
    expect(selectCalendarDay(open, d(2026, 10, 17), { mode: "single", isUnavailable: weekend })).toBeUndefined();
  });

  it("marks range ends, the middle and the hover preview", () => {
    const closed = calendarSelection(["2026-10-12", "2026-10-14"], "range");
    expect(calendarDayMarks("2026-10-12", closed, "range")).toMatchObject({ rangeStart: true, selected: true });
    expect(calendarDayMarks("2026-10-13", closed, "range")).toMatchObject({ rangeMiddle: true });
    expect(calendarDayMarks("2026-10-14", closed, "range")).toMatchObject({ rangeEnd: true });
    const open = calendarSelection(["2026-10-12"], "range");
    expect(calendarDayMarks("2026-10-11", open, "range", "2026-10-10")).toMatchObject({ rangeMiddle: true });
    expect(calendarDayMarks("2026-10-12", open, "range", "2026-10-10")).toMatchObject({ rangeEnd: true });
  });

  it("matches day rules", () => {
    expect(matchesDate(d(2026, 10, 12), "2026-10-12")).toBe(true);
    expect(matchesDate(d(2026, 10, 12), { from: "2026-10-10", to: "2026-10-12" })).toBe(true);
    expect(matchesDate(d(2026, 10, 12), { before: "2026-10-12" })).toBe(false);
    expect(matchesDate(d(2026, 10, 12), [{ after: "2026-10-11" }])).toBe(true);
    expect(toCivilDate("2026-10")).toEqual(d(2026, 10, 1));
  });

  it("labels headings, weekdays, weeks and step bounds", () => {
    expect(calendarHeadingText(d(2026, 10, 1), 2, "en-US", "short")).toBe("Oct 2026 – Nov 2026");
    expect(calendarWeekdayLabels("en-US", 1, "short")[0]).toEqual({
      weekday: 1,
      label: "Mon",
      name: "Monday",
      weekend: false,
    });
    expect(calendarMonthWeeks(d(2026, 2, 1), 0, true)).toHaveLength(6);
    expect(calendarStepBounds({ month: d(2026, 10, 1), months: 2, max: d(2026, 11, 30) })).toEqual({
      backward: true,
      forward: false,
    });
    expect(datePlaceholder("en-US")).toBe("MM/DD/YYYY");
    expect(longDateText(d(2026, 10, 16), "en-US")).toBe("Friday, October 16, 2026");
  });
});
