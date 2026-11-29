// The calendar on Solid's headless path: the primitive owns the grid, the roving
// tab stop and the keyboard grammar; Solid owns the elements and the DOM focus
// that follows a move.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Calendar } from "../src/calendar";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const date = (year: number, month: number, day: number) => ({ year, month, day });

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

const press = (element: Element, key: string, init: KeyboardEventInit = {}): boolean => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("Solid Calendar", () => {
  it("renders the grid, the weekday row and one row per week", () => {
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} label="Pick a day" />
    ));
    const grid = gridOf(view);
    expect(grid.getAttribute("aria-label")).toBe("Pick a day");
    expect(grid.getAttribute("data-slot")).toBe("calendar-grid");
    expect(view.querySelectorAll('[role="row"][data-slot="calendar-week"]')).toHaveLength(5);
    expect(cellsOf(view)).toHaveLength(35);
    expect(cellFor(view, "2024-01-15")?.textContent).toBe("15");
    expect(cellFor(view, "2023-12-31")?.hasAttribute("data-outside")).toBe(true);
    const names = [...view.querySelectorAll('[role="columnheader"]')].map(
      (header) => header.textContent,
    );
    expect(names).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  });

  it("puts exactly one cell in the tab order and marks today", () => {
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} />
    ));
    expect(tabbable(view)).toHaveLength(1);
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(cellFor(view, "2024-01-10")?.getAttribute("aria-current")).toBe("date");
  });

  it("reports a clicked day and moves the tab stop", () => {
    const onSelect = vi.fn();
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} onSelect={onSelect} />
    ));
    cellFor(view, "2024-01-20")?.click();
    expect(onSelect).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-20");
  });

  it("moves focus with the arrow keys and keeps the cells in place", () => {
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} />
    ));
    const first = cellFor(view, "2024-01-10");
    press(gridOf(view), "ArrowRight");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-11");
    expect(document.activeElement?.getAttribute("data-date")).toBe("2024-01-11");
    // The cell is the same node, patched rather than recreated.
    expect(cellFor(view, "2024-01-10")).toBe(first);
    press(gridOf(view), "ArrowDown");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-18");
    press(gridOf(view), "Home");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-14");
  });

  it("selects the focused day with Enter and Space", () => {
    const onSelect = vi.fn();
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} onSelect={onSelect} />
    ));
    expect(press(gridOf(view), "Enter")).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith(date(2024, 1, 10));
    press(gridOf(view), " ");
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("refuses a blocked day and keeps the tab stop", () => {
    const onSelect = vi.fn();
    const view = renderView(() => (
      <Calendar
        month={date(2024, 1, 15)}
        today={date(2024, 1, 10)}
        isDateDisabled={(day) => day.day === 12}
        onSelect={onSelect}
      />
    ));
    cellFor(view, "2024-01-12")?.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(cellFor(view, "2024-01-12")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("has no tab stop when disabled, and refuses a selection when read-only", () => {
    const disabled = renderView(() => <Calendar month={date(2024, 1, 15)} disabled />);
    expect(gridOf(disabled).getAttribute("aria-disabled")).toBe("true");
    expect(tabbable(disabled)).toHaveLength(0);
    dispose?.();

    const onSelect = vi.fn();
    const readOnly = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} readOnly onSelect={onSelect} />
    ));
    expect(gridOf(readOnly).getAttribute("aria-readonly")).toBe("true");
    expect(tabbable(readOnly)).toHaveLength(1);
    cellFor(readOnly, "2024-01-20")?.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("renders the header frame with the heading and the selects", () => {
    const view = renderView(() => (
      <Calendar month={date(2024, 1, 15)} today={date(2024, 1, 10)} header />
    ));
    const frame = view.firstElementChild;
    expect(frame?.getAttribute("data-slot")).toBe("calendar");
    expect(frame?.querySelector("h2")?.textContent).toBe("January 2024");
    const month = frame?.querySelector<HTMLSelectElement>('select[data-part="month"]');
    const year = frame?.querySelector<HTMLSelectElement>('select[data-part="year"]');
    expect(month?.value).toBe("1");
    expect(year?.value).toBe("2024");
    expect(month?.querySelectorAll("option")).toHaveLength(12);
    expect(year?.querySelectorAll("option")).toHaveLength(21);
    expect(frame?.querySelector('[role="grid"]')).not.toBeNull();
  });

  it("reports a month pick and moves an uncontrolled calendar", () => {
    const onMonthChange = vi.fn();
    const view = renderView(() => (
      <Calendar today={date(2024, 1, 10)} header onMonthChange={onMonthChange} />
    ));
    const select = view.querySelector<HTMLSelectElement>('select[data-part="month"]')!;
    select.value = "3";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onMonthChange).toHaveBeenLastCalledWith(date(2024, 3, 1));
    expect(view.querySelector("h2")?.textContent).toBe("March 2024");
    expect(cellFor(view, "2024-03-15")).not.toBeNull();
    expect(view.querySelector<HTMLSelectElement>('select[data-part="month"]')?.value).toBe("3");
  });

  it("follows a controlled month from a signal", () => {
    const [month, setMonth] = createSignal(date(2024, 1, 15));
    const view = renderView(() => <Calendar month={month()} today={date(2024, 1, 10)} />);
    expect(cellFor(view, "2024-01-15")).not.toBeNull();
    setMonth(date(2024, 2, 15));
    expect(cellFor(view, "2024-02-15")).not.toBeNull();
    expect(cellFor(view, "2024-01-15")).toBeNull();
  });

  it("forwards class, data-* and aria-* to the grid", () => {
    const view = renderView(() => (
      <Calendar
        month={date(2024, 1, 15)}
        id="cal"
        class="month"
        data-testid="calendar"
        aria-describedby="hint"
      />
    ));
    const grid = gridOf(view);
    expect(grid.id).toBe("cal");
    expect(grid.className).toBe("month");
    expect(grid.getAttribute("data-testid")).toBe("calendar");
    expect(grid.getAttribute("aria-describedby")).toBe("hint");
  });

  it("forwards its ref to the grid element", () => {
    let element: HTMLElement | null = null;
    const view = renderView(() => (
      <Calendar
        month={date(2024, 1, 15)}
        today={date(2024, 1, 10)}
        ref={(value: unknown) => {
          element = value as HTMLElement | null;
        }}
      />
    ));
    expect(element).toBe(gridOf(view));
  });
});
