// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { DateInput, DateInputSegment, createDateInputController } from "../src/date-input";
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
import { TimeInput } from "../src/time-input";

afterEach(() => {
  document.body.innerHTML = "";
});

function mountVue(component: unknown, props: Record<string, unknown> = {}, slots?: Record<string, unknown>) {
  return mount(
    defineComponent({ setup: () => () => h(component as never, props as never, slots as never) }),
    { attachTo: document.body },
  );
}

describe("TimeInput capabilities", () => {
  it("capability(time-input.form) submits HH:MM under its name and reports text for text values", async () => {
    const reports: unknown[] = [];
    const wrapper = mountVue(TimeInput, {
      name: "alarm",
      required: true,
      granularity: "second",
      defaultValue: "07:45",
      onChange: (value: unknown) => reports.push(value),
    });
    const carrier = (wrapper.element as HTMLElement).querySelector<HTMLInputElement>('input[type="hidden"][name="alarm"]');
    expect(carrier?.value).toBe("07:45:00");
    expect(carrier?.required).toBe(true);
    const minute = wrapper.findAll("input").filter((node) => node.attributes("type") !== "hidden")[1]!;
    await minute.trigger("keydown", { key: "ArrowUp" });
    await nextTick();
    expect(reports.at(-1)).toBe("07:46");
    expect((wrapper.element as HTMLElement).querySelector<HTMLInputElement>('input[name="alarm"]')?.value).toBe("07:46:00");
  });

  it("capability(time-input.hour-cycle) shows a 12-hour clock with the period button", () => {
    const twelve = mountVue(TimeInput, { hourCycle: 12, defaultValue: { hour: 15, minute: 5 } });
    const hour = (twelve.element as HTMLElement).querySelector<HTMLInputElement>('input[data-part="input-segment"]');
    expect(hour?.value).toBe("3");
    expect((twelve.element as HTMLElement).querySelector('[data-part="period"]')?.textContent).toBe("PM");
    const day = mountVue(TimeInput, { hourCycle: 24, defaultValue: { hour: 15, minute: 5 } });
    expect((day.element as HTMLElement).querySelector<HTMLInputElement>('input[data-part="input-segment"]')?.value).toBe("15");
    expect((day.element as HTMLElement).querySelector('[data-part="period"]')).toBeNull();
  });
});

describe("DateInput capabilities", () => {
  const segmentsOf = (root: Element) => [...root.querySelectorAll<HTMLInputElement>('input[data-slot="date-input-segment"]')];
  const press = async (node: Element, key: string) => {
    node.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    await nextTick();
  };

  it("capability(date-input.segmented) types and steps a date-time segment by segment", async () => {
    const reports: unknown[] = [];
    const wrapper = mountVue(DateInput, {
      label: "Departs",
      granularity: "minute",
      hourCycle: 24,
      defaultValue: "2026-11-02T14:30",
      onChange: (value: unknown) => reports.push(value),
    });
    const root = wrapper.element as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(segmentsOf(root).map((node) => node.getAttribute("data-type"))).toEqual([
      "month",
      "day",
      "year",
      "hour",
      "minute",
    ]);
    await press(segmentsOf(root)[3]!, "ArrowUp");
    expect(reports.at(-1)).toBe("2026-11-02T15:30");
    await press(segmentsOf(root)[1]!, "0");
    await press(segmentsOf(root)[1]!, "9");
    expect(reports.at(-1)).toBe("2026-11-09T15:30");
    expect(document.activeElement).toBe(segmentsOf(root)[2]);

    const custom = mountVue(DateInput, { granularity: "day" }, {
      default: ({ segments }: { segments: readonly { key: string; type: string }[] }) =>
        segments.map((segment) => h(DateInputSegment, { key: segment.key, segment, class: "custom" } as never)),
    });
    expect((custom.element as HTMLElement).querySelectorAll(".custom").length).toBeGreaterThan(3);
  });

  it("capability(date-input.form) submits the ISO text under its name", async () => {
    const wrapper = mountVue(DateInput, { name: "due", required: true, defaultValue: "2026-03-04" });
    const carrier = (wrapper.element as HTMLElement).querySelector<HTMLInputElement>('input[type="hidden"]');
    expect(carrier?.name).toBe("due");
    expect(carrier?.required).toBe(true);
    expect(carrier?.value).toBe("2026-03-04");
  });

  it("capability(date-input.unavailable) marks an unavailable day invalid", () => {
    const wrapper = mountVue(DateInput, { unavailable: { weekday: [0, 6] }, defaultValue: "2026-11-01" });
    expect((wrapper.element as HTMLElement).getAttribute("aria-invalid")).toBe("true");
    const fine = mountVue(DateInput, { unavailable: { weekday: [0, 6] }, defaultValue: "2026-11-02" });
    expect((fine.element as HTMLElement).hasAttribute("aria-invalid")).toBe(false);
  });

  it("capability(date-input.controller) sets, clears and focuses through the controller", async () => {
    const controller = createDateInputController();
    const reports: unknown[] = [];
    mountVue(DateInput, { name: "due", controller, onChange: (value: unknown) => reports.push(value) });
    controller.api?.setValue("2026-05-06");
    await nextTick();
    expect(reports.at(-1)).toBe("2026-05-06");
    expect(controller.api?.value()).toEqual({ year: 2026, month: 5, day: 6 });
    controller.api?.focus("year");
    expect(document.activeElement?.getAttribute("data-type")).toBe("year");
    controller.api?.clear();
    await nextTick();
    expect(reports.at(-1)).toBeNull();

    const plain = createDateInputController();
    mountVue(DateInput, { controller: plain, defaultValue: { year: 2026, month: 1, day: 2 } });
    plain.api?.focus();
    expect(document.activeElement?.tagName).toBe("INPUT");
    expect(plain.api?.value()).toEqual({ year: 2026, month: 1, day: 2 });
  });

  it("capability(date-input.field-id) puts the id on the element a label names", () => {
    const plain = mountVue(DateInput, { id: "due" });
    expect((plain.element as HTMLElement).querySelector("input#due")).not.toBeNull();
    const segmented = mountVue(DateInput, { id: "when", granularity: "day" });
    expect((segmented.element as HTMLElement).id).toBe("when");
  });
});

describe("Calendar capabilities", () => {
  const dayOf = (root: Element, iso: string) => root.querySelector<HTMLElement>(`[data-date="${iso}"]`)!;
  const click = async (node: Element) => {
    node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await nextTick();
  };
  const changes = () => {
    const seen: [unknown, unknown][] = [];
    return { seen, onChange: (value: unknown, details: unknown) => seen.push([value, details]) };
  };

  it("capability(calendar.mode) selects ranges and sets with reasons, previews and restores on Escape", async () => {
    const log = changes();
    const wrapper = mountVue(Calendar, { mode: "range", defaultValue: ["2026-10-12", "2026-10-14"], onChange: log.onChange });
    const root = wrapper.element as HTMLElement;
    expect(dayOf(root, "2026-10-12").hasAttribute("data-range-start")).toBe(true);
    expect(dayOf(root, "2026-10-13").hasAttribute("data-in-range")).toBe(true);
    expect(dayOf(root, "2026-10-14").getAttribute("aria-selected")).toBe("true");
    await click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)).toEqual([["2026-10-20"], { reason: "day-press" }]);
    dayOf(root, "2026-10-22").dispatchEvent(new MouseEvent("mouseenter"));
    await nextTick();
    expect(dayOf(root, "2026-10-21").hasAttribute("data-range-middle")).toBe(true);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await nextTick();
    expect(log.seen.at(-1)).toEqual([["2026-10-12", "2026-10-14"], { reason: "escape" }]);
    await click(dayOf(root, "2026-10-12"));
    await click(dayOf(root, "2026-10-15"));
    expect(log.seen.at(-1)).toEqual([["2026-10-12", "2026-10-15"], { reason: "day-press" }]);

    const multiple = changes();
    const set = mountVue(Calendar, { mode: "multiple", defaultValue: ["2026-10-01"], onChange: multiple.onChange });
    await click(dayOf(set.element as HTMLElement, "2026-10-03"));
    expect(multiple.seen.at(-1)?.[0]).toEqual(["2026-10-01", "2026-10-03"]);
  });

  it("capability(calendar.unavailable) refuses unavailable days and restarts ranges that span one", async () => {
    const log = changes();
    const wrapper = mountVue(Calendar, {
      mode: "range",
      defaultValue: ["2026-10-12"],
      unavailable: { weekday: [0, 6] },
      onChange: log.onChange,
    });
    const root = wrapper.element as HTMLElement;
    expect(dayOf(root, "2026-10-17").hasAttribute("data-unavailable")).toBe(true);
    await click(dayOf(root, "2026-10-17"));
    expect(log.seen).toEqual([]);
    await click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-20"]);
  });

  it("capability(calendar.deselectable) clears the selected day on a second press", async () => {
    const log = changes();
    const wrapper = mountVue(Calendar, { deselectable: true, defaultValue: "2026-10-12", onChange: log.onChange });
    await click(dayOf(wrapper.element as HTMLElement, "2026-10-12"));
    expect(log.seen.at(-1)?.[0]).toBeUndefined();
  });

  it("capability(calendar.range-limits) refuses ranges shorter than minDays or longer than maxDays", async () => {
    const log = changes();
    const wrapper = mountVue(Calendar, {
      mode: "range",
      defaultValue: ["2026-10-12"],
      minDays: 3,
      maxDays: 5,
      onChange: log.onChange,
    });
    const root = wrapper.element as HTMLElement;
    await click(dayOf(root, "2026-10-13"));
    await click(dayOf(root, "2026-10-20"));
    expect(log.seen).toEqual([]);
    await click(dayOf(root, "2026-10-15"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-12", "2026-10-15"]);
  });

  it("capability(calendar.months) shows several months and pages by all of them", async () => {
    const wrapper = mountVue(Calendar, { months: 2, pageBy: "page", defaultMonth: { year: 2026, month: 10, day: 1 } });
    const root = wrapper.element as HTMLElement;
    expect(root.querySelectorAll('[data-slot="calendar-grid"], table').length).toBe(2);
    expect(root.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    await click(root.querySelector('[data-part="next"]')!);
    expect(root.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(calendar.formats) formats the heading and the weekday headers", () => {
    const wrapper = mountVue(Calendar, {
      monthFormat: "short",
      weekdayFormat: "narrow",
      defaultMonth: { year: 2026, month: 10, day: 1 },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(root.querySelector("abbr")?.textContent).toBe("S");
    expect(root.querySelector("abbr")?.getAttribute("title")).toBe("Sunday");
  });

  it("capability(calendar.controller) sets the value, the month and the focus", async () => {
    const controller = createCalendarController();
    const log = changes();
    const wrapper = mountVue(Calendar, { mode: "single", controller, onChange: log.onChange, defaultMonth: { year: 2026, month: 1, day: 1 } });
    controller.api!.setValue("2026-03-05");
    await nextTick();
    expect(log.seen.at(-1)).toEqual(["2026-03-05", { reason: "imperative" }]);
    controller.api!.setMonth("2026-03-01");
    await nextTick();
    expect((wrapper.element as HTMLElement).querySelector("h2")?.textContent).toBe("March 2026");
    controller.api!.focus("2026-05-09");
    await nextTick();
    expect(controller.api!.focusedDate()).toEqual({ year: 2026, month: 5, day: 9 });
  });

  it("capability(calendar.parts) composes the calendar from its parts with custom day content", async () => {
    const log = changes();
    const wrapper = mountVue(
      Calendar,
      { mode: "single", defaultValue: "2026-10-16", onChange: log.onChange },
      {
        default: () => [
          h(CalendarPrevious, null, () => "prev"),
          h(CalendarHeading, null, { default: ({ label }: { label: string }) => `Shown: ${label}` }),
          h(CalendarNext),
          h(CalendarGrid, null, () => [
            h(CalendarWeekdays, null, { default: ({ index }: { index: number }) => h(CalendarWeekday, { index }) }),
            h(CalendarWeeks, null, {
              default: (cell: { date: string }) =>
                h(CalendarDay, { value: cell.date }, {
                  default: (state: { label: string; selected: boolean }) => (state.selected ? `[${state.label}]` : state.label),
                }),
            }),
          ]),
        ],
      },
    );
    const root = wrapper.element as HTMLElement;
    expect(root.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(dayOf(root, "2026-10-16").textContent).toBe("[16]");
    await click(dayOf(root, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toBe("2026-10-20");
    expect(dayOf(root, "2026-10-20").textContent).toBe("[20]");
  });
});
