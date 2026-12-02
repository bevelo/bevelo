// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import { For } from "solid-js";
import { DateInput, DateInputSegment, createDateInputController } from "../src/date-input";
import { TimeInput } from "../src/time-input";
import { Calendar, createCalendarController } from "../src/calendar";
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "../src/calendar-compound";

const disposers: (() => void)[] = [];

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  disposers.push(render(node, container));
  return container;
}

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.innerHTML = "";
});

const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
};

describe("TimeInput capabilities", () => {
  it("capability(time-input.form) submits HH:MM under its name and reports text for text values", () => {
    const reports: unknown[] = [];
    const view = renderView(() => (
      <TimeInput
        name="alarm"
        required
        granularity="second"
        defaultValue="07:45"
        onChange={(value) => reports.push(value)}
      />
    ));
    const carrier = () => view.querySelector<HTMLInputElement>('input[type="hidden"][name="alarm"]');
    expect(carrier()?.value).toBe("07:45:00");
    expect(carrier()?.required).toBe(true);
    key(view.querySelectorAll('[data-part="input-segment"]')[1]!, "ArrowUp");
    expect(reports.at(-1)).toBe("07:46");
    expect(carrier()?.value).toBe("07:46:00");
  });

  it("capability(time-input.hour-cycle) shows a 12-hour clock with the period button", () => {
    const twelve = renderView(() => <TimeInput hourCycle={12} defaultValue={{ hour: 15, minute: 5 }} />);
    expect(twelve.querySelector<HTMLInputElement>('[data-part="input-segment"]')?.value).toBe("3");
    expect(twelve.querySelector('[data-part="period"]')?.textContent).toBe("PM");
    const day = renderView(() => <TimeInput hourCycle={24} defaultValue={{ hour: 15, minute: 5 }} />);
    expect(day.querySelector<HTMLInputElement>('[data-part="input-segment"]')?.value).toBe("15");
    expect(day.querySelector('[data-part="period"]')).toBeNull();
  });
});

describe("DateInput capabilities", () => {
  const segmentsOf = (root: Element) => [
    ...root.querySelectorAll<HTMLInputElement>('input[data-slot="date-input-segment"]'),
  ];

  it("capability(date-input.segmented) types and steps a date-time segment by segment", () => {
    const reports: unknown[] = [];
    const view = renderView(() => (
      <DateInput
        label="Departs"
        granularity="minute"
        hourCycle={24}
        defaultValue="2026-11-02T14:30"
        onChange={(value) => reports.push(value)}
      />
    ));
    const root = view.firstElementChild!;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(segmentsOf(root).map((node) => node.getAttribute("data-type"))).toEqual([
      "month",
      "day",
      "year",
      "hour",
      "minute",
    ]);
    key(segmentsOf(root)[3]!, "ArrowUp");
    expect(reports.at(-1)).toBe("2026-11-02T15:30");
    key(segmentsOf(root)[1]!, "0");
    key(segmentsOf(root)[1]!, "9");
    expect(reports.at(-1)).toBe("2026-11-09T15:30");
    expect(document.activeElement).toBe(segmentsOf(root)[2]);

    const custom = renderView(() => (
      <DateInput granularity="day">
        {(state) => (
          <For each={state.segments}>{(segment) => <DateInputSegment segment={segment} class="custom" />}</For>
        )}
      </DateInput>
    ));
    expect(custom.querySelectorAll("input.custom").length).toBe(3);
  });

  it("capability(date-input.form) submits the ISO text under its name", () => {
    const view = renderView(() => <DateInput name="due" required defaultValue="2026-03-04" />);
    const carrier = view.querySelector<HTMLInputElement>('input[type="hidden"]');
    expect(carrier?.name).toBe("due");
    expect(carrier?.required).toBe(true);
    expect(carrier?.value).toBe("2026-03-04");
  });

  it("capability(date-input.unavailable) marks an unavailable day invalid", () => {
    const view = renderView(() => <DateInput unavailable={{ weekday: [0, 6] }} defaultValue="2026-11-01" />);
    expect(view.firstElementChild?.getAttribute("aria-invalid")).toBe("true");
    const fine = renderView(() => <DateInput unavailable={{ weekday: [0, 6] }} defaultValue="2026-11-02" />);
    expect(fine.firstElementChild?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("capability(date-input.controller) sets, clears and focuses through the controller", () => {
    const controller = createDateInputController();
    const reports: unknown[] = [];
    renderView(() => <DateInput name="due" controller={controller} onChange={(value) => reports.push(value)} />);
    controller.setValue("2026-05-06");
    expect(reports.at(-1)).toBe("2026-05-06");
    expect(controller.value()).toEqual({ year: 2026, month: 5, day: 6 });
    controller.focus("year");
    expect(document.activeElement?.getAttribute("data-type")).toBe("year");
    controller.clear();
    expect(reports.at(-1)).toBeNull();

    const plain = createDateInputController();
    renderView(() => <DateInput controller={plain} defaultValue={{ year: 2026, month: 1, day: 2 }} />);
    plain.focus();
    expect(document.activeElement?.tagName).toBe("INPUT");
    expect(plain.value()).toEqual({ year: 2026, month: 1, day: 2 });
  });

  it("capability(date-input.field-id) puts the id on the element a label names", () => {
    expect(renderView(() => <DateInput id="due" />).querySelector("input#due")).not.toBeNull();
    expect(renderView(() => <DateInput id="when" granularity="day" />).firstElementChild?.id).toBe("when");
  });
});

const dayOf = (root: ParentNode, iso: string) => root.querySelector<HTMLElement>(`[data-date="${iso}"]`)!;
const click = (node: Element): void => {
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};
const changeLog = () => {
  const seen: [unknown, unknown][] = [];
  return { seen, onChange: (value: unknown, details: unknown) => seen.push([value, details]) };
};

describe("Calendar capabilities", () => {
  it("capability(calendar.mode) selects ranges and sets with reasons, previews and restores on Escape", () => {
    const log = changeLog();
    const root = renderView(() => (
      <Calendar mode="range" defaultValue={["2026-10-12", "2026-10-14"]} onChange={log.onChange} />
    )).firstElementChild as HTMLElement;
    expect(dayOf(root, "2026-10-12").hasAttribute("data-range-start")).toBe(true);
    expect(dayOf(root, "2026-10-13").hasAttribute("data-in-range")).toBe(true);
    expect(dayOf(root, "2026-10-14").getAttribute("aria-selected")).toBe("true");
    click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)).toEqual([["2026-10-20"], { reason: "day-press" }]);
    dayOf(root, "2026-10-22").dispatchEvent(new MouseEvent("mouseenter"));
    expect(dayOf(root, "2026-10-21").hasAttribute("data-range-middle")).toBe(true);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(log.seen.at(-1)).toEqual([["2026-10-12", "2026-10-14"], { reason: "escape" }]);

    const multiple = changeLog();
    const set = renderView(() => <Calendar mode="multiple" defaultValue={["2026-10-01"]} onChange={multiple.onChange} />);
    click(dayOf(set, "2026-10-03"));
    expect(multiple.seen.at(-1)?.[0]).toEqual(["2026-10-01", "2026-10-03"]);
  });

  it("capability(calendar.unavailable) refuses unavailable days and restarts ranges that span one", () => {
    const log = changeLog();
    const root = renderView(() => (
      <Calendar mode="range" defaultValue={["2026-10-12"]} unavailable={{ weekday: [0, 6] }} onChange={log.onChange} />
    ));
    expect(dayOf(root, "2026-10-17").hasAttribute("data-unavailable")).toBe(true);
    click(dayOf(root, "2026-10-17"));
    expect(log.seen).toEqual([]);
    click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-20"]);
  });

  it("capability(calendar.deselectable) clears the selected day on a second press", () => {
    const log = changeLog();
    const root = renderView(() => <Calendar deselectable defaultValue="2026-10-12" onChange={log.onChange} />);
    click(dayOf(root, "2026-10-12"));
    expect(log.seen.at(-1)?.[0]).toBeUndefined();
    expect(log.seen).toHaveLength(1);
  });

  it("capability(calendar.range-limits) refuses ranges shorter than minDays or longer than maxDays", () => {
    const log = changeLog();
    const root = renderView(() => (
      <Calendar mode="range" defaultValue={["2026-10-12"]} minDays={3} maxDays={5} onChange={log.onChange} />
    ));
    click(dayOf(root, "2026-10-13"));
    click(dayOf(root, "2026-10-20"));
    expect(log.seen).toEqual([]);
    click(dayOf(root, "2026-10-15"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-12", "2026-10-15"]);
  });

  it("capability(calendar.months) shows several months and pages by all of them", () => {
    const root = renderView(() => <Calendar months={2} pageBy="page" defaultMonth={{ year: 2026, month: 10, day: 1 }} />);
    expect(root.querySelectorAll("table").length).toBe(2);
    expect(root.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    click(root.querySelector('[data-part="next"]')!);
    expect(root.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(calendar.formats) formats the heading and the weekday headers", () => {
    const root = renderView(() => (
      <Calendar monthFormat="short" weekdayFormat="narrow" defaultMonth={{ year: 2026, month: 10, day: 1 }} />
    ));
    expect(root.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(root.querySelector("abbr")?.textContent).toBe("S");
    expect(root.querySelector("abbr")?.getAttribute("title")).toBe("Sunday");
  });

  it("capability(calendar.controller) sets the value, the month and the focus", () => {
    const controller = createCalendarController();
    const log = changeLog();
    const root = renderView(() => (
      <Calendar mode="single" controller={controller} onChange={log.onChange} defaultMonth={{ year: 2026, month: 1, day: 1 }} />
    ));
    controller.setValue("2026-03-05");
    expect(log.seen.at(-1)).toEqual(["2026-03-05", { reason: "imperative" }]);
    controller.setMonth("2026-03-01");
    expect(root.querySelector("h2")?.textContent).toBe("March 2026");
    controller.focus("2026-05-09");
    expect(controller.focusedDate()).toEqual({ year: 2026, month: 5, day: 9 });
  });

  it("capability(calendar.parts) composes the calendar from its parts with custom day content", () => {
    const log = changeLog();
    const root = renderView(() => (
      <Calendar mode="single" defaultValue="2026-10-16" onChange={log.onChange}>
        <CalendarPrevious>prev</CalendarPrevious>
        <CalendarHeading>{({ label }) => `Shown: ${label}`}</CalendarHeading>
        <CalendarNext />
        <CalendarGrid>
          <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay value={cell.date}>{(state) => (state.selected ? `[${state.label}]` : state.label)}</CalendarDay>
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </Calendar>
    ));
    expect(root.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(dayOf(root, "2026-10-16").textContent).toBe("[16]");
    click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toBe("2026-10-20");
    expect(dayOf(root, "2026-10-20").textContent).toBe("[20]");
  });
});
