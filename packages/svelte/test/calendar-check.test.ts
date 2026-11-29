// The calendar grid's selection, roving tab stop, keyboard focus, and header in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Calendar from "../src/calendar.svelte";

const day = (year: number, month: number, day: number) => ({ year, month, day });
const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountCalendar(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Calendar, { target, props }) as never);
  flushSync();
  return target;
}
const gridOf = (root: ParentNode): HTMLElement => root.querySelector("[role='grid']") as HTMLElement;
const cellsOf = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[role='gridcell']")];
const cellFor = (root: ParentNode, iso: string): HTMLElement | null => root.querySelector(`[data-date='${iso}']`);
const tabbable = (root: ParentNode): HTMLElement[] => cellsOf(root).filter((cell) => cell.getAttribute("tabindex") === "0");
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};

describe("svelte calendar", () => {
  it("renders the labelled grid, weekday row, and weeks", () => {
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10), label: "Pick a day" });
    expect(gridOf(view).getAttribute("aria-label")).toBe("Pick a day");
    expect(view.querySelectorAll("[role='row'][data-slot='calendar-week']")).toHaveLength(5);
    expect(cellsOf(view)).toHaveLength(35);
    expect(cellFor(view, "2024-01-15")?.textContent).toBe("15");
    expect([...view.querySelectorAll("[role='columnheader']")].map((node) => node.textContent)).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  });

  it("puts exactly one cell in the tab order and marks today", () => {
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10) });
    expect(tabbable(view)).toHaveLength(1);
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-10");
    expect(cellFor(view, "2024-01-10")?.getAttribute("aria-current")).toBe("date");
  });

  it("reports a clicked day and moves the tab stop", () => {
    const onSelect = vi.fn();
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10), onSelect });
    click(cellFor(view, "2024-01-20")!);
    expect(onSelect).toHaveBeenCalledWith(day(2024, 1, 20));
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-20");
  });

  it("moves focus with the arrow keys", () => {
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10) });
    key(gridOf(view), "ArrowRight");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-11");
    expect((document.activeElement as HTMLElement | null)?.getAttribute("data-date")).toBe("2024-01-11");
    key(gridOf(view), "ArrowDown");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-18");
    key(gridOf(view), "Home");
    expect(tabbable(view)[0]?.getAttribute("data-date")).toBe("2024-01-14");
  });

  it("selects the focused day with Enter and refuses blocked days", () => {
    const onSelect = vi.fn();
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10), onSelect });
    expect(key(gridOf(view), "Enter").defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith(day(2024, 1, 10));

    const blocked = vi.fn();
    const view2 = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10), isDateDisabled: (date: { day: number }) => date.day === 12, onSelect: blocked });
    click(cellFor(view2, "2024-01-12")!);
    expect(blocked).not.toHaveBeenCalled();
    expect(cellFor(view2, "2024-01-12")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("renders the header frame with heading and selects", () => {
    const view = mountCalendar({ month: day(2024, 1, 15), today: day(2024, 1, 10), header: true });
    const frame = view.firstElementChild as HTMLElement;
    expect(frame.getAttribute("data-slot")).toBe("calendar");
    expect(frame.querySelector("h2")?.textContent).toBe("January 2024");
    expect(frame.querySelector<HTMLSelectElement>("select[data-part='month']")?.value).toBe("1");
    expect(frame.querySelector<HTMLSelectElement>("select[data-part='year']")?.value).toBe("2024");
  });

  it("reports a month pick and moves an uncontrolled calendar", () => {
    const onMonthChange = vi.fn();
    const view = mountCalendar({ today: day(2024, 1, 10), header: true, onMonthChange });
    const select = view.querySelector<HTMLSelectElement>("select[data-part='month']")!;
    select.value = "3";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(onMonthChange).toHaveBeenLastCalledWith(day(2024, 3, 1));
    expect(view.querySelector("h2")?.textContent).toBe("March 2024");
    expect(cellFor(view, "2024-03-15")).not.toBeNull();
  });
});
