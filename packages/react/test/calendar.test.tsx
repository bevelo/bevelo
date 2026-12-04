// The calendar on the headless path: the primitive owns the grid, the roving tab
// stop and the keyboard grammar; React owns the elements and the DOM focus that
// follows a move.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  createCalendarController,
} from "../src/calendar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const date = (year: number, month: number, day: number) => ({ year, month, day });

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const gridOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[role="grid"]');
  if (found === null) {
    throw new Error("no calendar grid");
  }
  return found;
};

const cellsOf = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="gridcell"]'),
];

const cellFor = (root: HTMLElement, iso: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-date="${iso}"]`);

const tabbable = (root: HTMLElement): HTMLElement[] =>
  cellsOf(root).filter((cell) => cell.getAttribute("tabindex") === "0");

const press = (element: Element, key: string): void => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
};

describe("Calendar", () => {
  it("renders a labelled grid with a weekday row and one row per week", () => {
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} label="Pick a day" />,
    );
    const grid = gridOf(view.container);
    expect(grid.tagName).toBe("DIV");
    expect(grid.getAttribute("aria-label")).toBe("Pick a day");
    expect(grid.getAttribute("data-slot")).toBe("calendar-grid");
    expect(grid.getAttribute("data-part")).toBe("grid");
    expect(view.container.querySelectorAll('[role="row"][data-slot="calendar-week"]')).toHaveLength(5);
    expect(cellsOf(view.container)).toHaveLength(35);
    expect(cellFor(view.container, "2024-01-15")?.textContent).toBe("15");
    expect(cellFor(view.container, "2023-12-31")?.hasAttribute("data-outside")).toBe(true);
    const names = [...view.container.querySelectorAll('[role="columnheader"]')].map(
      (header) => header.textContent,
    );
    expect(names).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    view.unmount();
  });

  it("puts exactly one cell in the tab order and marks today", () => {
    const view = render(<Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} />);
    expect(tabbable(view.container)).toHaveLength(1);
    expect(tabbable(view.container)[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(cellFor(view.container, "2024-01-10")?.getAttribute("aria-current")).toBe("date");
    view.unmount();
  });

  it("reports a clicked day and moves the tab stop to it", () => {
    const onSelect = vi.fn();
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} onSelect={onSelect} />,
    );
    act(() => cellFor(view.container, "2024-01-20")?.click());
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(tabbable(view.container)[0]?.getAttribute("data-date")).toBe("2024-01-20");
    view.unmount();
  });

  it("moves focus with the arrow keys and the tab stop follows", () => {
    const onSelect = vi.fn();
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} onSelect={onSelect} />,
    );
    press(gridOf(view.container), "ArrowRight");
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-11");
    expect(tabbable(view.container)[0]?.getAttribute("data-date")).toBe("2024-01-11");
    press(gridOf(view.container), "ArrowDown");
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-18");
    press(gridOf(view.container), "Home");
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-14");
    expect(onSelect).not.toHaveBeenCalled();
    view.unmount();
  });

  it("selects the focused day with Enter", () => {
    const onSelect = vi.fn();
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} onSelect={onSelect} />,
    );
    press(gridOf(view.container), "Enter");
    expect(onSelect).toHaveBeenCalledWith(date(2024, 1, 10));
    view.unmount();
  });

  it("refuses a blocked day and leaves the tab stop alone", () => {
    const onSelect = vi.fn();
    const view = render(
      <Calendar
        month={date(2024, 1, 15)}
        today={date(2024, 1, 10)}
        isDateDisabled={(day) => day.day === 12}
        onSelect={onSelect}
      />,
    );
    act(() => cellFor(view.container, "2024-01-12")?.click());
    expect(onSelect).not.toHaveBeenCalled();
    expect(tabbable(view.container)[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(cellFor(view.container, "2024-01-12")?.getAttribute("aria-disabled")).toBe("true");
    view.unmount();
  });

  it("has no tab stop when disabled", () => {
    const view = render(<Calendar month={date(2024, 1, 15)} disabled />);
    expect(gridOf(view.container).getAttribute("aria-disabled")).toBe("true");
    expect(tabbable(view.container)).toHaveLength(0);
    view.unmount();
  });

  it("keeps a read-only grid reachable but reports nothing", () => {
    const onSelect = vi.fn();
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} readOnly onSelect={onSelect} />,
    );
    expect(gridOf(view.container).getAttribute("aria-readonly")).toBe("true");
    expect(tabbable(view.container)).toHaveLength(1);
    act(() => cellFor(view.container, "2024-01-20")?.click());
    expect(onSelect).not.toHaveBeenCalled();
    view.unmount();
  });

  it("renders the header frame with a heading and the two selects", () => {
    const view = render(
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} header />,
    );
    const frame = view.container.firstElementChild;
    expect(frame?.getAttribute("data-slot")).toBe("calendar");
    expect(frame?.querySelector("h2")?.textContent).toBe("January 2024");
    const month = frame?.querySelector<HTMLSelectElement>('select[data-part="month"]');
    const year = frame?.querySelector<HTMLSelectElement>('select[data-part="year"]');
    expect(month?.value).toBe("1");
    expect(year?.value).toBe("2024");
    expect(month?.querySelectorAll("option")).toHaveLength(12);
    expect(year?.querySelectorAll("option")).toHaveLength(21);
    expect(frame?.querySelector('[role="grid"]')).not.toBeNull();
    view.unmount();
  });

  it("reports a month pick and moves an uncontrolled calendar", () => {
    const onMonthChange = vi.fn();
    const view = render(
      <Calendar today={date(2024, 1, 10)} header onMonthChange={onMonthChange} />,
    );
    const select = view.container.querySelector<HTMLSelectElement>('select[data-part="month"]')!;
    act(() => {
      select.value = "3";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onMonthChange).toHaveBeenLastCalledWith(date(2024, 3, 1));
    expect(view.container.querySelector("h2")?.textContent).toBe("March 2024");
    expect(cellFor(view.container, "2024-03-15")).not.toBeNull();
    view.unmount();
  });

  it("follows a controlled month without moving on its own", () => {
    const view = render(<Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} />);
    expect(cellFor(view.container, "2024-01-15")).not.toBeNull();
    view.rerender(<Calendar month={date(2024, 2, 15)} today={date(2024, 1, 10)} />);
    expect(cellFor(view.container, "2024-02-15")).not.toBeNull();
    view.unmount();
  });

  it("forwards id, className, data-* and aria-* to the grid", () => {
    const view = render(
      <Calendar
        month={date(2024, 1, 15)}
        id="cal"
        className="month"
        data-testid="calendar"
        aria-describedby="hint"
      />,
    );
    const grid = gridOf(view.container);
    expect(grid.id).toBe("cal");
    expect(grid.className).toBe("month");
    expect(grid.getAttribute("data-testid")).toBe("calendar");
    expect(grid.getAttribute("aria-describedby")).toBe("hint");
    view.unmount();
  });

  it("exposes the api through its controller and hands ref the grid", () => {
    const controller = createCalendarController();
    let element: HTMLElement | null = null;
    const view = render(
      <Calendar
        month={date(2024, 1, 15)}
        today={date(2024, 1, 10)}
        controller={controller}
        ref={(value) => {
          element = value;
        }}
      />,
    );
    expect(element).toBe(gridOf(view.container));
    expect(controller.focusedDate()).toEqual(date(2024, 1, 10));
    view.unmount();
  });

  it("navigates months with the header previous and next buttons", () => {
    const onMonthChange = vi.fn();
    const view = render(
      <Calendar today={date(2024, 1, 10)} header onMonthChange={onMonthChange} />,
    );
    const prev = view.container.querySelector<HTMLButtonElement>('[data-part="previous"]');
    const next = view.container.querySelector<HTMLButtonElement>('[data-part="next"]');
    expect(prev).not.toBeNull();
    expect(next).not.toBeNull();
    act(() => next?.click());
    expect(onMonthChange).toHaveBeenLastCalledWith(date(2024, 2, 1));
    expect(view.container.querySelector("h2")?.textContent).toBe("February 2024");
    act(() => prev?.click());
    expect(onMonthChange).toHaveBeenLastCalledWith(date(2024, 1, 1));
    expect(view.container.querySelector("h2")?.textContent).toBe("January 2024");
    view.unmount();
  });

  it("steps compound months by 1 and supports 2-month range selection, hover preview, and unavailable guard", () => {
    const onChange = vi.fn();
    const view = render(
      <Calendar
        mode="range"
        months={2}
        defaultValue={["2026-10-12", "2026-10-14"]}
        unavailable="2026-10-20"
        onChange={onChange}
      >
        <div>
          <CalendarPrevious />
          <CalendarHeading />
          <CalendarNext />
        </div>
        <div>
          <CalendarGrid offset={0}>
            <CalendarWeekdays>{(i) => <CalendarWeekday index={i} />}</CalendarWeekdays>
            <CalendarWeeks>{(c) => <CalendarDay value={c.date} />}</CalendarWeeks>
          </CalendarGrid>
          <CalendarGrid offset={1}>
            <CalendarWeekdays>{(i) => <CalendarWeekday index={i} />}</CalendarWeekdays>
            <CalendarWeeks>{(c) => <CalendarDay value={c.date} />}</CalendarWeeks>
          </CalendarGrid>
        </div>
      </Calendar>,
    );

    const next = view.container.querySelector<HTMLButtonElement>('[data-slot="calendar-next"]')!;
    act(() => next.click());
    expect(view.container.querySelector('[data-slot="calendar-heading"]')?.textContent).toMatch(/November\s\u2013\sDecember 2026/);

    const prev = view.container.querySelector<HTMLButtonElement>('[data-slot="calendar-previous"]')!;
    act(() => prev.click());
    expect(view.container.querySelector('[data-slot="calendar-heading"]')?.textContent).toMatch(/October\s\u2013\sNovember 2026/);

    // The first press on Oct 28 starts a range without changing the value; hover Nov 02 in the offset=1 grid.
    act(() => cellFor(view.container, "2026-10-28")?.click());
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      cellFor(view.container, "2026-11-02")?.dispatchEvent(
        new MouseEvent("mouseover", { bubbles: true }),
      );
    });
    expect(cellFor(view.container, "2026-10-30")?.hasAttribute("data-range-middle")).toBe(true);
    expect(cellFor(view.container, "2026-11-02")?.hasAttribute("data-range-end")).toBe(true);

    // Complete across months on Nov 03.
    act(() => cellFor(view.container, "2026-11-03")?.click());
    expect(onChange).toHaveBeenLastCalledWith(["2026-10-28", "2026-11-03"], { reason: "item-press" });
    expect(cellFor(view.container, "2026-10-28")?.hasAttribute("data-range-start")).toBe(true);
    expect(cellFor(view.container, "2026-11-01")?.hasAttribute("data-range-middle")).toBe(true);
    expect(cellFor(view.container, "2026-11-03")?.hasAttribute("data-range-end")).toBe(true);
    expect(cellFor(view.container, "2026-10-12")?.hasAttribute("data-selected")).toBe(false);

    // Spanning across unavailable Oct 20 restarts from the pressed day instead of committing an invalid span.
    act(() => cellFor(view.container, "2026-10-18")?.click());
    act(() => cellFor(view.container, "2026-10-22")?.click());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(cellFor(view.container, "2026-10-22")?.hasAttribute("data-range-start")).toBe(true);
    view.unmount();
  });
});
