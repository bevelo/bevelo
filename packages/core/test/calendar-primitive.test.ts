// The calendar's contract without a view: the grid the primitive reports, the
// attributes each cell carries, the roving tab stop, the keyboard grammar and the
// month choices. The wrappers' tests pin the DOM; these pin the decisions.

import { describe, expect, it, vi } from "vite-plus/test";
import { calendarPrimitive } from "../src/primitives/calendar";

const date = (year: number, month: number, day: number) => ({ year, month, day });

const january = { month: date(2024, 1, 15), today: date(2024, 1, 10) };

describe("calendar primitive grid", () => {
  it("reports the visible grid and its focusable edges", () => {
    const calendar = calendarPrimitive(january);
    const grid = calendar.api.grid();
    expect(grid.weeks).toHaveLength(5);
    expect(grid.weeks.flat()).toHaveLength(35);
    expect(calendar.api.days()[0]).toEqual(date(2023, 12, 31));
    expect(calendar.api.days().at(-1)).toEqual(date(2024, 2, 3));
    calendar.dispose();
  });

  it("publishes the grid as the root with its label and state hooks", () => {
    const calendar = calendarPrimitive({ ...january, label: "Pick a day" });
    const root = calendar.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("grid");
    expect(root?.attrs["aria-label"]).toBe("Pick a day");
    expect(root?.attrs["data-slot"]).toBe("calendar-grid");
    expect(root?.attrs["data-part"]).toBe("grid");
    expect(root?.attrs["aria-disabled"]).toBeUndefined();
    expect(root?.attrs["data-readonly"]).toBeUndefined();
    calendar.dispose();
  });

  it("marks a day cell with its date, outside, today, selected and blocked state", () => {
    const calendar = calendarPrimitive({
      month: date(2024, 1, 15),
      today: date(2024, 1, 10),
      selected: date(2024, 1, 12),
      isDateDisabled: (day) => day.day === 13,
    });
    const outside = calendar.part("day", 0);
    expect(outside?.attrs["data-date"]).toBe("2023-12-31");
    expect(outside?.attrs["data-outside"]).toBe("");
    expect(outside?.attrs["role"]).toBe("gridcell");
    expect(outside?.attrs["data-part"]).toBe("day");
    expect(outside?.attrs["data-slot"]).toBe("calendar-day");

    const today = calendar.part("day", 10);
    expect(today?.attrs["data-date"]).toBe("2024-01-10");
    expect(today?.attrs["data-today"]).toBe("");
    expect(today?.attrs["aria-current"]).toBe("date");

    const selected = calendar.part("day", 12);
    expect(selected?.attrs["data-selected"]).toBe("");
    expect(selected?.attrs["aria-selected"]).toBe("true");

    const blocked = calendar.part("day", 13);
    expect(blocked?.attrs["data-disabled"]).toBe("");
    expect(blocked?.attrs["aria-disabled"]).toBe("true");
    calendar.dispose();
  });

  it("exposes the day number and flags in the part state", () => {
    const calendar = calendarPrimitive(january);
    const cell = calendar.part("day", 15);
    expect(cell?.state).toMatchObject({
      iso: "2024-01-15",
      day: 15,
      outside: false,
      today: false,
      selected: false,
      disabled: false,
      tabStop: false,
    });
    calendar.dispose();
  });

  it("puts exactly one cell in the tab order", () => {
    const calendar = calendarPrimitive(january);
    expect(calendar.api.tabStop()).toBe(10);
    expect(calendar.part("day", 10)?.attrs["tabindex"]).toBe(0);
    expect(calendar.part("day", 9)?.attrs["tabindex"]).toBe(-1);
    expect(calendar.part("day", 11)?.attrs["tabindex"]).toBe(-1);
    calendar.dispose();
  });

  it("prefers the selection, then today, then the first of the month", () => {
    const selection = calendarPrimitive({ ...january, selected: date(2024, 1, 12) });
    expect(selection.api.focusedDate()).toEqual(date(2024, 1, 12));
    selection.dispose();

    const firstOfMonth = calendarPrimitive({ month: date(2024, 1, 15) });
    expect(firstOfMonth.api.focusedDate()).toEqual(date(2024, 1, 1));
    firstOfMonth.dispose();
  });

  it("never reads the clock: today defaults to the epoch", () => {
    const calendar = calendarPrimitive({ month: date(2024, 1, 15) });
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 1));
    expect(calendar.part("day", 0)?.attrs["data-today"]).toBeUndefined();
    calendar.dispose();
  });
});

describe("calendar primitive keyboard", () => {
  it("moves by a day and by a week and reports the focus the adapter follows", () => {
    const calendar = calendarPrimitive(january);
    expect(calendar.part("root")?.state["focusIso"]).toBeUndefined();
    expect(calendar.api.handleKey("ArrowRight")).toBe(true);
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 11));
    expect(calendar.part("root")?.state["focusIso"]).toBe("2024-01-11");
    expect(calendar.api.tabStop()).toBe(11);
    calendar.api.handleKey("ArrowDown");
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 18));
    calendar.api.handleKey("ArrowUp");
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 11));
    calendar.api.handleKey("ArrowLeft");
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 10));
    calendar.dispose();
  });

  it("moves Home and End to the week's edges", () => {
    const calendar = calendarPrimitive(january);
    expect(calendar.api.handleKey("Home")).toBe(true);
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 7));
    calendar.api.handleKey("End");
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 13));
    calendar.dispose();
  });

  it("moves a month per page, a year with Shift, and turns the month to show the day", () => {
    const months: ReturnType<typeof date>[] = [];
    const calendar = calendarPrimitive({
      defaultMonth: date(2024, 1, 15),
      today: date(2024, 1, 10),
      onMonthChange: (month: ReturnType<typeof date>) => months.push(month),
    });
    calendar.api.handleKey("PageDown");
    expect(calendar.api.focusedDate()).toEqual(date(2024, 2, 10));
    expect(calendar.api.month()).toEqual(date(2024, 2, 1));
    calendar.api.handleKey("PageUp", { shiftKey: true });
    expect(calendar.api.focusedDate()).toEqual(date(2023, 2, 10));
    expect(months).toEqual([date(2024, 2, 1), date(2023, 2, 1)]);
    calendar.dispose();
  });

  it("swaps Left and Right right to left", () => {
    const calendar = calendarPrimitive(january);
    calendar.api.handleKey("ArrowLeft", { rtl: true });
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 11));
    calendar.dispose();
  });

  it("leaves keys it does not own to the browser", () => {
    const calendar = calendarPrimitive(january);
    for (const key of ["a", "Escape", "Tab"]) {
      expect(calendar.api.handleKey(key)).toBe(false);
    }
    calendar.dispose();
  });

  it("stays on max rather than moving past it", () => {
    const calendar = calendarPrimitive({
      month: date(2024, 1, 15),
      today: date(2024, 1, 30),
      max: date(2024, 1, 30),
    });
    expect(calendar.api.handleKey("ArrowRight")).toBe(true);
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 30));
    calendar.dispose();
  });

  it("chooses the focused day on Enter and Space", () => {
    const onSelect = vi.fn();
    const calendar = calendarPrimitive({ ...january, onSelect });
    expect(calendar.api.handleKey("Enter")).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith(date(2024, 1, 10));
    calendar.api.handleKey(" ");
    expect(onSelect).toHaveBeenCalledTimes(2);
    calendar.dispose();
  });
});

describe("calendar primitive selection and off states", () => {
  it("reports a click once, with a copy of the day", () => {
    const onSelect = vi.fn();
    const calendar = calendarPrimitive({ ...january, onSelect });
    calendar.part("day", 20)?.on.click?.(new Event("click"));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]).toEqual(date(2024, 1, 20));
    expect(calendar.part("root")?.state["focusIso"]).toBe("2024-01-20");
    calendar.dispose();
  });

  it("refuses a blocked day from the pointer", () => {
    const onSelect = vi.fn();
    const calendar = calendarPrimitive({
      ...january,
      selected: date(2024, 1, 2),
      isDateDisabled: (day) => day.day === 1,
      onSelect,
    });
    calendar.part("day", 1)?.on.click?.(new Event("click"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(calendar.api.tabStop()).toBe(2);
    calendar.dispose();
  });

  it("keeps a read-only grid focusable and refuses a selection", () => {
    const onSelect = vi.fn();
    const calendar = calendarPrimitive({ ...january, readOnly: true, onSelect });
    expect(calendar.part("root")?.attrs["aria-readonly"]).toBe("true");
    expect(calendar.api.tabStop()).toBe(10);
    calendar.part("day", 15)?.on.click?.(new Event("click"));
    expect(onSelect).not.toHaveBeenCalled();
    // Read-only still moves focus; it does not report a choice.
    expect(calendar.api.focusedDate()).toEqual(date(2024, 1, 15));
    calendar.dispose();
  });

  it("has no tab stop when disabled or when every day is blocked", { timeout: 30_000 }, () => {
    const disabled = calendarPrimitive({ ...january, disabled: true });
    expect(disabled.part("root")?.attrs["aria-disabled"]).toBe("true");
    expect(disabled.api.tabStop()).toBe(-1);
    expect(disabled.part("day", 10)?.attrs["tabindex"]).toBe(-1);
    disabled.dispose();

    const blocked = calendarPrimitive({ ...january, isDateDisabled: () => true });
    expect(blocked.api.tabStop()).toBe(-1);
    expect(blocked.api.handleKey("ArrowRight")).toBe(false);
    expect(blocked.api.handleKey("Enter")).toBe(true);
    blocked.dispose();
  });
});

describe("calendar primitive header and month choices", () => {
  it("renders the frame, the heading and the two selects only with header", () => {
    const plain = calendarPrimitive(january);
    expect(plain.part("frame")).toBeUndefined();
    expect(plain.part("heading")).toBeUndefined();
    expect(plain.part("month")).toBeUndefined();
    plain.dispose();

    const headed = calendarPrimitive({ ...january, header: true });
    expect(headed.part("frame")?.attrs["data-slot"]).toBe("calendar");
    expect(headed.part("header")?.attrs["data-calendar-header"]).toBe("");
    expect(headed.part("heading")?.tag).toBe("h2");
    expect(headed.part("heading")?.state["text"]).toBe("January 2024");
    expect(headed.part("month")?.attrs["value"]).toBe("1");
    expect(headed.part("month")?.attrs["data-part"]).toBe("month");
    expect(headed.part("year")?.attrs["value"]).toBe("2024");
    expect(headed.part("year")?.attrs["data-part"]).toBe("year");
    headed.dispose();
  });

  it("names the months in the locale and bounds them by min/max", () => {
    const calendar = calendarPrimitive({
      ...january,
      header: true,
      locale: "en-US",
      min: date(2024, 3, 1),
      max: date(2024, 9, 30),
    });
    const months = calendar.api.months();
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ value: 1, label: "January", disabled: true });
    expect(months[2]?.disabled).toBe(false);
    expect(months[8]?.disabled).toBe(false);
    expect(months[9]?.disabled).toBe(true);
    expect(calendar.api.years()).toEqual([2024]);
    calendar.dispose();
  });

  it("picks a month when uncontrolled and reports the request either way", () => {
    const onMonthChange = vi.fn();
    const calendar = calendarPrimitive({
      today: date(2024, 1, 10),
      header: true,
      onMonthChange,
    });
    calendar.api.pickMonth(date(2024, 3, 20));
    expect(onMonthChange).toHaveBeenLastCalledWith(date(2024, 3, 1));
    expect(calendar.api.month()).toEqual(date(2024, 3, 1));
    calendar.dispose();

    const controlled = calendarPrimitive({
      month: date(2024, 1, 15),
      today: date(2024, 1, 10),
      header: true,
      onMonthChange,
    });
    controlled.api.pickMonth(date(2024, 3, 20));
    expect(controlled.api.month()).toEqual(date(2024, 1, 1));
    controlled.dispose();
  });

  it("aligns the weekday names to weekStartsOn", () => {
    const sunday = calendarPrimitive(january);
    expect(sunday.api.weekdayNames()).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    sunday.dispose();
    const monday = calendarPrimitive({ ...january, weekStartsOn: 1 });
    expect(monday.api.weekdayNames()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(monday.part("weekday", 0)?.state["name"]).toBe("Mon");
    monday.dispose();
  });

  it("follows a controlled month update", () => {
    const calendar = calendarPrimitive(january);
    expect(calendar.api.month()).toEqual(date(2024, 1, 1));
    calendar.update({ month: date(2024, 2, 15) });
    expect(calendar.api.month()).toEqual(date(2024, 2, 1));
    expect(calendar.api.days()[0]).toEqual(date(2024, 1, 28));
    calendar.dispose();
  });

  it("pads every month to six rows when fixedWeeks is on", () => {
    const loose = calendarPrimitive({ month: date(2024, 2, 10) });
    expect(loose.api.grid().weeks).toHaveLength(5);
    loose.dispose();
    const pinned = calendarPrimitive({ month: date(2024, 2, 10), fixedWeeks: true });
    expect(pinned.api.grid().weeks).toHaveLength(6);
    pinned.dispose();
  });
});
