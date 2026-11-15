import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CivilDate } from "@ui-kit/date";
import {
  DEFAULT_TODAY,
  calendar,
  calendarGrid,
  moveFocus,
  resolveFocus,
} from "../src/components/calendar";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

function mount(options: Parameters<typeof calendar>[0] = {}) {
  const instance = calendar(options);
  document.body.append(instance.element);
  return instance;
}

const cells = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="gridcell"]'),
];
const rows = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[role="row"]')];
const headerNames = (root: Element): (string | null)[] =>
  [...root.querySelectorAll("[role=columnheader]")].map((element) => element.textContent);
const isoList = (root: Element): (string | null)[] =>
  cells(root).map((cell) => cell.getAttribute("data-date"));
const cellFor = (root: Element, iso: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-date="' + iso + '"]');
const tabbable = (root: Element): HTMLElement[] =>
  cells(root).filter((cell) => cell.getAttribute("tabindex") === "0");
const tabbableIso = (root: Element): string | null | undefined =>
  tabbable(root)[0]?.getAttribute("data-date");
const activeIso = (): string | null | undefined =>
  document.activeElement instanceof Element
    ? document.activeElement.getAttribute("data-date")
    : null;

// Presses a key on the focused cell, the way a browser delivers it: on the
// focused element, bubbling up to the grid. Returns whether the calendar
// handled the key — `dispatchEvent` returns false precisely when a handler
// called preventDefault(), so its return value means the opposite.
const press = (root: Element, name: string): boolean => {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("calendarGrid", () => {
  it("builds four to six seven-column weeks", () => {
    const cases: {
      month: CivilDate;
      weekStartsOn: 0 | 1;
      rows: number;
      first: CivilDate;
      last: CivilDate;
    }[] = [
      { month: date(2024, 1, 15), weekStartsOn: 0, rows: 5, first: date(2023, 12, 31), last: date(2024, 2, 3) },
      { month: date(2024, 1, 15), weekStartsOn: 1, rows: 5, first: date(2024, 1, 1), last: date(2024, 2, 4) },
      { month: date(2024, 2, 10), weekStartsOn: 0, rows: 5, first: date(2024, 1, 28), last: date(2024, 3, 2) },
      { month: date(2024, 2, 10), weekStartsOn: 1, rows: 5, first: date(2024, 1, 29), last: date(2024, 3, 3) },
      { month: date(2015, 2, 1), weekStartsOn: 0, rows: 4, first: date(2015, 2, 1), last: date(2015, 2, 28) },
      { month: date(2025, 3, 1), weekStartsOn: 0, rows: 6, first: date(2025, 2, 23), last: date(2025, 4, 5) },
      { month: date(2024, 9, 1), weekStartsOn: 1, rows: 6, first: date(2024, 8, 26), last: date(2024, 10, 6) },
    ];
    for (const testCase of cases) {
      const grid = calendarGrid(testCase);
      expect(grid.weeks).toHaveLength(testCase.rows);
      expect(grid.first).toEqual(testCase.first);
      expect(grid.last).toEqual(testCase.last);
      for (const week of grid.weeks) {
        expect(week).toHaveLength(7);
      }
      const rendered = grid.weeks.flat();
      expect(rendered).toHaveLength(testCase.rows * 7);
      expect(rendered[0]?.date).toEqual(testCase.first);
      expect(rendered[rendered.length - 1]?.date).toEqual(testCase.last);
    }
  });

  it("marks adjacent-month days as outside and counts the month's own days", () => {
    const grid = calendarGrid({ month: date(2024, 1, 15), weekStartsOn: 0 });
    const firstWeek = grid.weeks[0];
    expect(firstWeek?.[0]?.date).toEqual(date(2023, 12, 31));
    expect(firstWeek?.[0]?.inMonth).toBe(false);
    expect(firstWeek?.[1]?.date).toEqual(date(2024, 1, 1));
    expect(firstWeek?.[1]?.inMonth).toBe(true);
    expect(grid.weeks.flat().filter((cell) => cell.inMonth)).toHaveLength(31);

    const leap = calendarGrid({ month: date(2024, 2, 10), weekStartsOn: 0 });
    expect(leap.weeks.flat().filter((cell) => cell.inMonth)).toHaveLength(29);
  });

  it("drops outside days while keeping each day in its weekday column", () => {
    const grid = calendarGrid({ month: date(2024, 1, 15), weekStartsOn: 0, showOutsideDays: false });
    expect(grid.weeks.map((week) => week.length)).toEqual([6, 7, 7, 7, 4]);
    expect(grid.weeks.flat().every((cell) => cell.inMonth)).toBe(true);
    expect(grid.first).toEqual(date(2024, 1, 1));
    expect(grid.last).toEqual(date(2024, 1, 31));
    // January 1 2024 is a Monday, so with a Sunday-first column it can only be
    // the second column of a seven-column week; the first cell is the day itself
    // because Sunday December 31 was clipped.
    expect(grid.weeks[0]?.[0]?.date).toEqual(date(2024, 1, 1));
  });
});

describe("resolveFocus", () => {
  const january = calendarGrid({ month: date(2024, 1, 15), weekStartsOn: 0 });

  it("keeps the day the user moved to while it is visible", () => {
    expect(
      resolveFocus(january, { focus: date(2024, 1, 15), selected: date(2024, 1, 20), today: date(2024, 1, 5) }),
    ).toEqual(date(2024, 1, 15));
  });

  it("falls back through the selection, then today, then the first of the month", () => {
    expect(
      resolveFocus(january, { focus: date(2024, 6, 1), selected: date(2024, 1, 20), today: date(2024, 1, 5) }),
    ).toEqual(date(2024, 1, 20));
    expect(
      resolveFocus(january, { focus: date(2024, 6, 1), selected: date(2023, 1, 20), today: date(2024, 1, 5) }),
    ).toEqual(date(2024, 1, 5));
    expect(
      resolveFocus(january, { focus: undefined, selected: undefined, today: date(1999, 1, 1) }),
    ).toEqual(date(2024, 1, 1));
  });

  it("never starts on a clipped outside day", () => {
    const clipped = calendarGrid({ month: date(2024, 1, 15), weekStartsOn: 0, showOutsideDays: false });
    expect(
      resolveFocus(clipped, { focus: date(2023, 12, 31), selected: undefined, today: date(1999, 1, 1) }),
    ).toEqual(date(2024, 1, 1));
  });

  it("passes over a blocked focus day, selection and today in turn", () => {
    const blocked = (day: CivilDate): boolean => day.day % 2 === 0;
    expect(
      resolveFocus(january, {
        focus: date(2024, 1, 14),
        selected: date(2024, 1, 20),
        today: date(2024, 1, 5),
        isDateDisabled: blocked,
      }),
    ).toEqual(date(2024, 1, 5));
    expect(
      resolveFocus(january, {
        focus: undefined,
        selected: date(2024, 1, 20),
        today: date(2024, 1, 4),
        isDateDisabled: blocked,
      }),
    ).toEqual(date(2024, 1, 1));
  });

  it("falls back to the first enabled day when every candidate is blocked", () => {
    expect(
      resolveFocus(january, {
        focus: undefined,
        selected: date(2024, 1, 2),
        today: date(2024, 1, 4),
        isDateDisabled: (day) => day.day % 2 === 0,
      }),
    ).toEqual(date(2024, 1, 1));
  });
});

describe("moveFocus", () => {
  const bounds = {
    first: date(2023, 12, 31),
    last: date(2024, 2, 3),
    weekStartsOn: 0 as const,
  };

  it("moves by a day, a week, a month, or to a week edge", () => {
    const cases: [string, CivilDate][] = [
      ["ArrowLeft", date(2024, 1, 9)],
      ["ArrowRight", date(2024, 1, 11)],
      ["ArrowUp", date(2024, 1, 3)],
      ["ArrowDown", date(2024, 1, 17)],
      ["Home", date(2024, 1, 7)],
      ["End", date(2024, 1, 13)],
      ["PageUp", date(2023, 12, 31)],
      ["PageDown", date(2024, 2, 3)],
    ];
    for (const [name, expected] of cases) {
      expect(moveFocus(date(2024, 1, 10), name, bounds)).toEqual(expected);
    }
  });

  it("aligns Home and End to weekStartsOn", () => {
    const monday = { ...bounds, weekStartsOn: 1 as const };
    expect(moveFocus(date(2024, 1, 10), "Home", monday)).toEqual(date(2024, 1, 8));
    expect(moveFocus(date(2024, 1, 10), "End", monday)).toEqual(date(2024, 1, 14));
  });

  it("clamps to the visible edges instead of wrapping", () => {
    expect(moveFocus(date(2024, 2, 3), "ArrowRight", bounds)).toEqual(date(2024, 2, 3));
    expect(moveFocus(date(2023, 12, 31), "ArrowLeft", bounds)).toEqual(date(2023, 12, 31));
    expect(moveFocus(date(2024, 1, 1), "ArrowUp", bounds)).toEqual(date(2023, 12, 31));
    expect(moveFocus(date(2024, 1, 31), "ArrowDown", bounds)).toEqual(date(2024, 2, 3));
  });

  it("keeps page moves inside a clipped month", () => {
    const clipped = { first: date(2024, 1, 1), last: date(2024, 1, 31), weekStartsOn: 0 as const };
    expect(moveFocus(date(2024, 1, 10), "PageUp", clipped)).toEqual(date(2024, 1, 1));
    expect(moveFocus(date(2024, 1, 10), "PageDown", clipped)).toEqual(date(2024, 1, 31));
  });

  it("lands on the next month's last day when that month is shorter", () => {
    const february = { first: date(2024, 2, 1), last: date(2024, 2, 29), weekStartsOn: 0 as const };
    expect(moveFocus(date(2024, 1, 31), "PageDown", february)).toEqual(date(2024, 2, 29));
  });

  it("ignores keys it does not own", () => {
    expect(moveFocus(date(2024, 1, 10), "a", bounds)).toBeUndefined();
    expect(moveFocus(date(2024, 1, 10), "Escape", bounds)).toBeUndefined();
    expect(moveFocus(date(2024, 1, 10), "Tab", bounds)).toBeUndefined();
  });

  it("skips a blocked run in the direction of the key", () => {
    const blocked = {
      ...bounds,
      isDateDisabled: (day: CivilDate): boolean => day.day >= 11 && day.day <= 14,
    };
    expect(moveFocus(date(2024, 1, 10), "ArrowRight", blocked)).toEqual(date(2024, 1, 15));
    expect(moveFocus(date(2024, 1, 15), "ArrowLeft", blocked)).toEqual(date(2024, 1, 10));
  });

  it("gives up at the grid edge instead of wrapping", () => {
    const blocked = {
      ...bounds,
      isDateDisabled: (day: CivilDate): boolean => day.day >= 31 || day.month !== 1,
    };
    // Jan 31 and every February day are blocked, so there is nowhere forward.
    expect(moveFocus(date(2024, 1, 30), "ArrowRight", blocked)).toBeUndefined();
    expect(moveFocus(date(2024, 1, 30), "ArrowDown", blocked)).toBeUndefined();
    // Backwards is still open.
    expect(moveFocus(date(2024, 1, 30), "ArrowLeft", blocked)).toEqual(date(2024, 1, 29));
  });
});

describe("calendar rendering", () => {
  it("renders a labelled grid with a header row and one row per week", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 5), label: "Pick a day" });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("grid");
    expect(root.getAttribute("aria-label")).toBe("Pick a day");
    expect(rows(root)).toHaveLength(6);
    expect(cells(root)).toHaveLength(35);
    expect(isoList(root)[0]).toBe("2023-12-31");
    expect(isoList(root).at(-1)).toBe("2024-02-03");
    expect(new Set(isoList(root)).size).toBe(35);
  });

  it("shows the day number in each cell", () => {
    const instance = mount({ month: date(2024, 1, 15) });
    expect(cellFor(instance.element, "2024-01-15")?.textContent).toBe("15");
    expect(cellFor(instance.element, "2023-12-31")?.textContent).toBe("31");
  });

  it("orders the weekday header from weekStartsOn", () => {
    const sunday = mount({ month: date(2024, 1, 15) });
    expect(headerNames(sunday.element)).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
    const monday = mount({ month: date(2024, 1, 15), weekStartsOn: 1 });
    expect(headerNames(monday.element)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
  });

  it("wraps an out-of-range weekStartsOn into 0..6", () => {
    const base = isoList(mount({ month: date(2024, 1, 15) }).element);
    expect(isoList(mount({ month: date(2024, 1, 15), weekStartsOn: 7 }).element)).toEqual(base);
    expect(isoList(mount({ month: date(2024, 1, 15), weekStartsOn: 2.5 }).element)).toEqual(
      isoList(mount({ month: date(2024, 1, 15), weekStartsOn: 2 }).element),
    );
    expect(isoList(mount({ month: date(2024, 1, 15), weekStartsOn: -1 }).element)).toEqual(
      isoList(mount({ month: date(2024, 1, 15), weekStartsOn: 6 }).element),
    );
  });

  it("marks days of adjacent months with data-outside", () => {
    const instance = mount({ month: date(2024, 1, 15) });
    expect(cellFor(instance.element, "2023-12-31")?.hasAttribute("data-outside")).toBe(true);
    expect(cellFor(instance.element, "2024-02-03")?.hasAttribute("data-outside")).toBe(true);
    expect(cellFor(instance.element, "2024-01-01")?.hasAttribute("data-outside")).toBe(false);
  });

  it("renders only the month when showOutsideDays is false", () => {
    const instance = mount({ month: date(2024, 1, 15), showOutsideDays: false });
    expect(instance.element.querySelectorAll("[data-outside]")).toHaveLength(0);
    expect(cells(instance.element)).toHaveLength(31);
    expect(isoList(instance.element)[0]).toBe("2024-01-01");
    expect(isoList(instance.element).at(-1)).toBe("2024-01-31");
  });

  it("marks today without ever reading the clock", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    const marked = [...instance.element.querySelectorAll("[data-today]")];
    expect(marked).toHaveLength(1);
    expect(marked[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(marked[0]?.getAttribute("aria-current")).toBe("date");

    // The default today is the epoch, never whatever the host clock says.
    const unmarked = mount({ month: date(2024, 1, 15) });
    expect(unmarked.element.querySelectorAll("[data-today]")).toHaveLength(0);
    expect(DEFAULT_TODAY).toEqual({ year: 1970, month: 1, day: 1 });
  });

  it("marks the selected day in data and ARIA", () => {
    const instance = mount({ month: date(2024, 1, 15), selected: date(2024, 1, 12) });
    const selected = cellFor(instance.element, "2024-01-12");
    expect(selected?.getAttribute("data-selected")).toBe("");
    expect(selected?.getAttribute("aria-selected")).toBe("true");
    expect(cellFor(instance.element, "2024-01-11")?.hasAttribute("aria-selected")).toBe(false);
    expect(cellFor(instance.element, "2023-12-31")?.hasAttribute("aria-selected")).toBe(false);
  });

  it("reports disabled days through data and ARIA", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 5),
      selected: date(2024, 1, 11),
      isDateDisabled: (day) => day.day % 2 === 0,
    });
    const disabled = cellFor(instance.element, "2024-01-12");
    expect(disabled?.getAttribute("data-disabled")).toBe("");
    expect(disabled?.getAttribute("aria-disabled")).toBe("true");
    const enabled = cellFor(instance.element, "2024-01-11");
    expect(enabled?.hasAttribute("data-disabled")).toBe(false);
    expect(enabled?.hasAttribute("aria-disabled")).toBe(false);
    expect(instance.element.querySelectorAll("[data-disabled]")).toHaveLength(16);
  });

  it("puts exactly one cell in the tab order", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    const root = instance.element;
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbableIso(root)).toBe("2024-01-10");
    for (const cell of cells(root)) {
      const expected = cell === tabbable(root)[0] ? "0" : "-1";
      expect(cell.getAttribute("tabindex")).toBe(expected);
    }
  });
});

describe("calendar initial focus", () => {
  it("prefers the selected day over today", () => {
    const instance = mount({ month: date(2024, 1, 15), selected: date(2024, 1, 12), today: date(2024, 1, 5) });
    expect(tabbableIso(instance.element)).toBe("2024-01-12");
  });

  it("falls back to today, then to the first of the month", () => {
    expect(tabbableIso(mount({ month: date(2024, 1, 15), today: date(2024, 1, 5) }).element)).toBe(
      "2024-01-05",
    );
    expect(tabbableIso(mount({ month: date(2024, 1, 15) }).element)).toBe("2024-01-01");
  });

  it("never starts on an outside day of a clipped grid", () => {
    const instance = mount({ month: date(2024, 1, 15), showOutsideDays: false });
    expect(tabbableIso(instance.element)).toBe("2024-01-01");
  });
});

describe("calendar keyboard", () => {
  it("moves focus by day and by week, and the tab stop follows", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    const root = instance.element;
    const dispatched = press(root, "ArrowRight");
    expect(dispatched).toBe(true);
    expect(activeIso()).toBe("2024-01-11");
    settle();
    expect(tabbableIso(root)).toBe("2024-01-11");
    expect(tabbable(root)).toHaveLength(1);

    press(root, "ArrowDown");
    expect(activeIso()).toBe("2024-01-18");
    press(root, "ArrowUp");
    expect(activeIso()).toBe("2024-01-11");
    press(root, "ArrowLeft");
    expect(activeIso()).toBe("2024-01-10");
    expect(instance.api.focusedDate()).toEqual(date(2024, 1, 10));
  });

  it("moves Home and End to the week's edges", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    press(instance.element, "Home");
    expect(activeIso()).toBe("2024-01-07");
    press(instance.element, "End");
    expect(activeIso()).toBe("2024-01-13");
  });

  it("aligns Home and End to weekStartsOn", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10), weekStartsOn: 1 });
    press(instance.element, "Home");
    expect(activeIso()).toBe("2024-01-08");
    press(instance.element, "End");
    expect(activeIso()).toBe("2024-01-14");
  });

  it("moves a month per page and clamps at the grid's edges", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    press(instance.element, "PageDown");
    expect(activeIso()).toBe("2024-02-03");
    press(instance.element, "PageUp");
    expect(activeIso()).toBe("2024-01-03");
    press(instance.element, "PageUp");
    expect(activeIso()).toBe("2023-12-31");
  });

  it("cannot move past a clipped month's edges", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 31), showOutsideDays: false });
    press(instance.element, "ArrowRight");
    expect(activeIso()).toBe("2024-01-31");
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-31");

    // Home lands on the week's first day (Sunday, Jan 28); moving one day back
    // stays inside the clipped month, and only the month's own edges stop it.
    press(instance.element, "Home");
    expect(activeIso()).toBe("2024-01-28");
    press(instance.element, "ArrowLeft");
    expect(activeIso()).toBe("2024-01-27");
    for (let step = 0; step < 40; step += 1) {
      press(instance.element, "ArrowLeft");
    }
    expect(activeIso()).toBe("2024-01-01");
  });

  it("can move into a shown outside day", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 31) });
    press(instance.element, "ArrowRight");
    expect(activeIso()).toBe("2024-02-01");
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-02-01");
  });

  it("arrowing across a blocked run lands on the next enabled day", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 10),
      isDateDisabled: (day) => day.day >= 11 && day.day <= 14,
    });
    press(instance.element, "ArrowRight");
    expect(activeIso()).toBe("2024-01-15");
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-15");
    press(instance.element, "ArrowLeft");
    expect(activeIso()).toBe("2024-01-10");
  });

  it("gives up rather than wrapping when the rest of the grid is blocked", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 30),
      isDateDisabled: (day) => day.day >= 31 || day.month !== 1,
    });
    // No enabled day in front of it, so the key is not claimed and the tab stop
    // stays where it was instead of jumping back behind the user.
    expect(press(instance.element, "ArrowRight")).toBe(false);
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-30");
    expect(tabbable(instance.element)).toHaveLength(1);
  });

  it("clamps at the grid's edges and does not follow the reading direction", () => {
    // The engine is built with wrap:false and rtl:false — the two options the
    // calendar documents: movement clamps rather than wraps, and the arrows
    // follow the date order rather than the reader's.
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 2, 3) });
    const root = instance.element;
    press(root, "ArrowRight");
    expect(activeIso()).toBe("2024-02-03");
    settle();
    expect(tabbableIso(root)).toBe("2024-02-03");
    expect(tabbable(root)).toHaveLength(1);

    root.setAttribute("dir", "rtl");
    press(root, "ArrowLeft");
    expect(activeIso()).toBe("2024-02-02");

    const first = mount({ month: date(2024, 1, 15), today: date(2024, 1, 1) });
    press(first.element, "ArrowLeft");
    expect(activeIso()).toBe("2023-12-31");
    press(first.element, "ArrowLeft");
    expect(activeIso()).toBe("2023-12-31");
  });

  it("leaves keys it does not own to the browser", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    for (const name of ["a", "Escape", "Tab"]) {
      expect(press(instance.element, name)).toBe(false);
    }
  });

  it("claims no movement when every day is blocked", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 10),
      isDateDisabled: () => true,
    });
    expect(press(instance.element, "Home")).toBe(false);
    expect(tabbable(instance.element)).toHaveLength(0);
  });

  it("never changes the displayed month on its own", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    press(instance.element, "PageDown");
    settle();
    expect(isoList(instance.element)[0]).toBe("2023-12-31");
    expect(isoList(instance.element).at(-1)).toBe("2024-02-03");
    expect(tabbableIso(instance.element)).toBe("2024-02-03");
  });
});

describe("calendar selection", () => {
  it("reports a click once, with a copy of the day", () => {
    const onSelect = vi.fn();
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10), onSelect });
    cellFor(instance.element, "2024-01-20")?.click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]).toEqual(date(2024, 1, 20));
    expect(activeIso()).toBe("2024-01-20");
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-20");
  });

  it("reports the focused day once per Enter and per Space", () => {
    const onSelect = vi.fn();
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10), onSelect });
    press(instance.element, "Enter");
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]).toEqual(date(2024, 1, 10));

    const space = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10), onSelect });
    press(space.element, " ");
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect.mock.calls[1]?.[0]).toEqual(date(2024, 1, 10));
  });

  it("refuses a disabled day from the pointer", () => {
    const onSelect = vi.fn();
    const instance = mount({
      month: date(2024, 1, 15),
      selected: date(2024, 1, 2),
      isDateDisabled: (day) => day.day === 1,
      onSelect,
    });
    cellFor(instance.element, "2024-01-01")?.click();
    expect(onSelect).not.toHaveBeenCalled();
    // Nor did the click move the tab stop into the blocked cell.
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-02");

    cellFor(instance.element, "2024-01-03")?.click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0]?.[0]).toEqual(date(2024, 1, 3));
  });

  it("never lands the tab stop on a selected day the host blocked", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 5),
      selected: date(2024, 1, 4),
      isDateDisabled: (day) => day.day % 2 === 0,
    });
    // The selection is blocked, the roving stop falls through to today.
    expect(tabbableIso(instance.element)).toBe("2024-01-05");
    expect(cellFor(instance.element, "2024-01-04")?.getAttribute("tabindex")).toBe("-1");
  });

  it("has no tab stop when every day in the grid is blocked", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 10),
      selected: date(2024, 1, 12),
      isDateDisabled: () => true,
    });
    expect(tabbable(instance.element)).toHaveLength(0);
    expect(cells(instance.element).every((cell) => cell.getAttribute("tabindex") === "-1")).toBe(
      true,
    );
    // Nothing to move to, so the arrows are left alone rather than claiming keys.
    expect(press(instance.element, "ArrowRight")).toBe(false);
    expect(press(instance.element, "Enter")).toBe(true);
  });
});

describe("calendar props", () => {
  it("re-renders the grid when the month changes and refocuses into it", () => {
    const instance = mount({
      month: date(2024, 1, 15),
      today: date(2024, 1, 5),
      selected: date(2024, 1, 10),
    });
    expect(tabbableIso(instance.element)).toBe("2024-01-10");

    instance.update({
      month: date(2024, 2, 15),
      today: date(2024, 1, 5),
      selected: date(2024, 1, 10),
    });
    settle();
    expect(isoList(instance.element)[0]).toBe("2024-01-28");
    expect(isoList(instance.element).at(-1)).toBe("2024-03-02");
    expect(tabbableIso(instance.element)).toBe("2024-02-01");
    expect(tabbable(instance.element)).toHaveLength(1);
  });

  it("moves the tab stop to a new selection", () => {
    const instance = mount({ month: date(2024, 1, 15), selected: date(2024, 1, 10) });
    expect(tabbableIso(instance.element)).toBe("2024-01-10");
    instance.update({ month: date(2024, 1, 15), selected: date(2024, 1, 20) });
    settle();
    expect(tabbableIso(instance.element)).toBe("2024-01-20");
  });

  it("keeps one tab stop when outside days are switched off", () => {
    const instance = mount({ month: date(2024, 1, 15), today: date(2024, 1, 10) });
    instance.update({ month: date(2024, 1, 15), today: date(2024, 1, 10), showOutsideDays: false });
    settle();
    expect(instance.element.querySelectorAll("[data-outside]")).toHaveLength(0);
    expect(tabbable(instance.element)).toHaveLength(1);
    expect(tabbableIso(instance.element)).toBe("2024-01-10");
  });

  it("stops rendering after dispose", () => {
    const instance = mount({ month: date(2024, 1, 15) });
    const element = instance.element;
    instance.dispose();
    instance.update({ month: date(2024, 2, 15) });
    settle();
    expect(isoList(element)[0]).toBe("2023-12-31");
  });
});
