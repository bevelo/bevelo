// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import DateInput from "../src/date-input.svelte";
import TimeInput from "../src/time-input.svelte";
import SegmentsHarness from "./date-input-segments-harness.svelte";
import Calendar from "../src/calendar.svelte";
import CalendarSnippets from "./calendar-snippets-harness.svelte";
import DatePicker from "../src/date-picker.svelte";
import PickerSnippets from "./date-picker-snippets-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function render(component: unknown, props: Record<string, unknown>): HTMLDivElement {
  return renderApp(component, props).target;
}

function renderApp(component: unknown, props: Record<string, unknown>) {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof TimeInput, { target, props }) as unknown as Record<string, never>;
  apps.push(app);
  flushSync();
  return { target, app: app as unknown as Record<string, () => Record<string, (...args: unknown[]) => unknown>> };
}

const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};

describe("TimeInput capabilities", () => {
  it("capability(time-input.form) submits HH:MM under its name and reports text for text values", () => {
    const reports: unknown[] = [];
    const view = render(TimeInput, {
      name: "alarm",
      required: true,
      granularity: "second",
      defaultValue: "07:45",
      onChange: (value: unknown) => reports.push(value),
    });
    const carrier = () => view.querySelector<HTMLInputElement>('input[type="hidden"][name="alarm"]');
    expect(carrier()?.value).toBe("07:45:00");
    expect(carrier()?.required).toBe(true);
    key(view.querySelectorAll("[role='spinbutton']")[1]!, "ArrowUp");
    expect(reports.at(-1)).toBe("07:46");
    expect(carrier()?.value).toBe("07:46:00");
  });

  it("capability(time-input.hour-cycle) shows a 12-hour clock with the period button", () => {
    const twelve = render(TimeInput, { hourCycle: 12, defaultValue: { hour: 15, minute: 5 } });
    expect(twelve.querySelector<HTMLInputElement>("[role='spinbutton']")?.value).toBe("3");
    expect(twelve.querySelector('[data-part="period"]')?.textContent).toBe("PM");
    const day = render(TimeInput, { hourCycle: 24, defaultValue: { hour: 15, minute: 5 } });
    expect(day.querySelector<HTMLInputElement>("[role='spinbutton']")?.value).toBe("15");
    expect(day.querySelector('[data-part="period"]')).toBeNull();
  });
});

describe("DateInput capabilities", () => {
  const segmentsOf = (root: Element) => [
    ...root.querySelectorAll<HTMLInputElement>('input[data-slot="date-input-segment"]'),
  ];

  it("capability(date-input.segmented) types and steps a date-time segment by segment", () => {
    const reports: unknown[] = [];
    const view = render(DateInput, {
      label: "Departs",
      granularity: "minute",
      hourCycle: 24,
      defaultValue: "2026-11-02T14:30",
      onChange: (value: unknown) => reports.push(value),
    });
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

    const custom = render(SegmentsHarness, {});
    expect(custom.querySelectorAll("input.custom").length).toBe(3);
  });

  it("capability(date-input.form) submits the ISO text under its name", () => {
    const view = render(DateInput, { name: "due", required: true, defaultValue: "2026-03-04" });
    const carrier = view.querySelector<HTMLInputElement>('input[type="hidden"]');
    expect(carrier?.name).toBe("due");
    expect(carrier?.required).toBe(true);
    expect(carrier?.value).toBe("2026-03-04");
  });

  it("capability(date-input.unavailable) marks an unavailable day invalid", () => {
    const view = render(DateInput, { unavailable: { weekday: [0, 6] }, defaultValue: "2026-11-01" });
    expect(view.firstElementChild?.getAttribute("aria-invalid")).toBe("true");
    const fine = render(DateInput, { unavailable: { weekday: [0, 6] }, defaultValue: "2026-11-02" });
    expect(fine.firstElementChild?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("capability(date-input.controller) sets, clears and focuses through api()", () => {
    const reports: unknown[] = [];
    const { app } = renderApp(DateInput, { name: "due", onChange: (value: unknown) => reports.push(value) });
    app.api!().setValue!("2026-05-06");
    flushSync();
    expect(reports.at(-1)).toBe("2026-05-06");
    expect(app.api!().value!()).toEqual({ year: 2026, month: 5, day: 6 });
    app.api!().focus!("year");
    expect(document.activeElement?.getAttribute("data-type")).toBe("year");
    app.api!().clear!();
    flushSync();
    expect(reports.at(-1)).toBeNull();

    const plain = renderApp(DateInput, { defaultValue: { year: 2026, month: 1, day: 2 } });
    plain.app.api!().focus!();
    expect(document.activeElement?.tagName).toBe("INPUT");
    expect(plain.app.api!().value!()).toEqual({ year: 2026, month: 1, day: 2 });
  });

  it("capability(date-input.field-id) puts the id on the element a label names", () => {
    expect(render(DateInput, { id: "due" }).querySelector("input#due")).not.toBeNull();
    expect(render(DateInput, { id: "when", granularity: "day" }).firstElementChild?.id).toBe("when");
  });
});

const dayOf = (root: ParentNode, iso: string) => root.querySelector<HTMLElement>(`[data-date="${iso}"]`)!;
const click = (node: Element): void => {
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const changeLog = () => {
  const seen: [unknown, unknown][] = [];
  return { seen, onChange: (value: unknown, details: unknown) => seen.push([value, details]) };
};

describe("Calendar capabilities", () => {
  it("capability(calendar.mode) selects ranges and sets with reasons, previews and restores on Escape", () => {
    const log = changeLog();
    const view = render(Calendar, { mode: "range", defaultValue: ["2026-10-12", "2026-10-14"], onChange: log.onChange });
    expect(dayOf(view, "2026-10-12").hasAttribute("data-range-start")).toBe(true);
    expect(dayOf(view, "2026-10-13").hasAttribute("data-in-range")).toBe(true);
    expect(dayOf(view, "2026-10-14").getAttribute("aria-selected")).toBe("true");
    click(dayOf(view, "2026-10-20"));
    expect(log.seen.at(-1)).toEqual([["2026-10-20"], { reason: "day-press" }]);
    dayOf(view, "2026-10-22").dispatchEvent(new MouseEvent("mouseenter"));
    flushSync();
    expect(dayOf(view, "2026-10-21").hasAttribute("data-range-middle")).toBe(true);
    view.firstElementChild!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flushSync();
    expect(log.seen.at(-1)).toEqual([["2026-10-12", "2026-10-14"], { reason: "escape" }]);

    const multiple = changeLog();
    const set = render(Calendar, { mode: "multiple", defaultValue: ["2026-10-01"], onChange: multiple.onChange });
    click(dayOf(set, "2026-10-03"));
    expect(multiple.seen.at(-1)?.[0]).toEqual(["2026-10-01", "2026-10-03"]);
  });

  it("capability(calendar.unavailable) refuses unavailable days and restarts ranges that span one", () => {
    const log = changeLog();
    const view = render(Calendar, {
      mode: "range",
      defaultValue: ["2026-10-12"],
      unavailable: { weekday: [0, 6] },
      onChange: log.onChange,
    });
    expect(dayOf(view, "2026-10-17").hasAttribute("data-unavailable")).toBe(true);
    click(dayOf(view, "2026-10-17"));
    expect(log.seen).toEqual([]);
    click(dayOf(view, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-20"]);
  });

  it("capability(calendar.deselectable) clears the selected day on a second press", () => {
    const log = changeLog();
    const view = render(Calendar, { deselectable: true, defaultValue: "2026-10-12", onChange: log.onChange });
    click(dayOf(view, "2026-10-12"));
    expect(log.seen).toHaveLength(1);
    expect(log.seen.at(-1)?.[0]).toBeUndefined();
  });

  it("capability(calendar.range-limits) refuses ranges shorter than minDays or longer than maxDays", () => {
    const log = changeLog();
    const view = render(Calendar, { mode: "range", defaultValue: ["2026-10-12"], minDays: 3, maxDays: 5, onChange: log.onChange });
    click(dayOf(view, "2026-10-13"));
    click(dayOf(view, "2026-10-20"));
    expect(log.seen).toEqual([]);
    click(dayOf(view, "2026-10-15"));
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-12", "2026-10-15"]);
  });

  it("capability(calendar.months) shows several months and pages by all of them", () => {
    const view = render(Calendar, { months: 2, pageBy: "page", defaultMonth: { year: 2026, month: 10, day: 1 } });
    expect(view.querySelectorAll('[role="grid"]').length).toBe(2);
    expect(view.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    click(view.querySelector('[data-part="next"]')!);
    expect(view.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(calendar.formats) formats the heading and the weekday headers", () => {
    const view = render(Calendar, { monthFormat: "short", weekdayFormat: "narrow", defaultMonth: { year: 2026, month: 10, day: 1 } });
    expect(view.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(view.querySelector("abbr")?.textContent).toBe("S");
    expect(view.querySelector("abbr")?.getAttribute("title")).toBe("Sunday");
  });

  it("capability(calendar.controller) sets the value, the month and the focus through api()", () => {
    const log = changeLog();
    const { target, app } = renderApp(Calendar, { mode: "single", onChange: log.onChange, defaultMonth: { year: 2026, month: 1, day: 1 } });
    app.api!().setValue!("2026-03-05");
    flushSync();
    expect(log.seen.at(-1)).toEqual(["2026-03-05", { reason: "imperative" }]);
    app.api!().setMonth!("2026-03-01");
    flushSync();
    expect(target.querySelector("h2")?.textContent).toBe("March 2026");
    app.api!().focus!("2026-05-09");
    flushSync();
    expect(app.api!().focusedDate!()).toEqual({ year: 2026, month: 5, day: 9 });
  });

  it("capability(calendar.parts) renders the heading, weekdays and days through snippets", () => {
    const log = changeLog();
    const view = render(CalendarSnippets, { onChange: log.onChange });
    expect(view.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(view.querySelector("b")?.textContent).toBe("Sun");
    expect(dayOf(view, "2026-10-16").textContent).toBe("[16]");
    click(dayOf(view, "2026-10-20"));
    expect(log.seen.at(-1)?.[0]).toBe("2026-10-20");
    expect(dayOf(view, "2026-10-20").textContent).toBe("[20]");
  });
});

describe("DatePicker capabilities", () => {
  const open = (root: Element): void => {
    root.querySelector<HTMLElement>('[data-slot="date-picker-trigger"]')!.click();
    flushSync();
  };
  const panel = () => [...document.querySelectorAll<HTMLElement>('[data-slot="date-picker-content"]')].at(-1) ?? null;
  const press = (iso: string): void => click(panel()!.querySelector(`[data-date="${iso}"]`)!);

  it("capability(date-picker.parts) renders hint, heading and days through snippets and picks a day", () => {
    const log = changeLog();
    const view = render(PickerSnippets, { onChange: log.onChange });
    expect(view.querySelector('[data-part="hint"]')?.textContent).toBe("Format: MM/DD/YYYY");
    open(view);
    expect(panel()!.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(panel()!.querySelector('[data-date="2026-10-16"]')?.textContent).toBe("[16]");
    press("2026-10-20");
    expect(log.seen.at(-1)).toEqual(["2026-10-20", { reason: "day-press" }]);
  });

  it("capability(date-picker.range) picks a range in two fields and submits both ends", () => {
    const log = changeLog();
    const view = render(DatePicker, { mode: "range", startName: "in", endName: "out", onChange: log.onChange });
    const [start, end] = [...view.querySelectorAll<HTMLInputElement>('input[data-slot="date-picker-input"]')];
    start!.value = "2026-10-12";
    start!.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    start!.dispatchEvent(new FocusEvent("blur"));
    flushSync();
    expect(log.seen.at(-1)).toEqual([["2026-10-12"], { reason: "input" }]);
    open(view);
    press("2026-10-15");
    expect(log.seen.at(-1)).toEqual([["2026-10-12", "2026-10-15"], { reason: "day-press" }]);
    expect(end!.value).toBe("2026-10-15");
    expect(view.querySelector<HTMLInputElement>('input[name="in"]')?.value).toBe("2026-10-12");
    expect(view.querySelector<HTMLInputElement>('input[name="out"]')?.value).toBe("2026-10-15");
  });

  it("capability(date-picker.unavailable) refuses unavailable days in the panel", () => {
    const log = changeLog();
    open(render(DatePicker, { defaultValue: "2026-10-16", unavailable: { weekday: [0, 6] }, onChange: log.onChange }));
    expect(panel()!.querySelector('[data-date="2026-10-17"]')?.hasAttribute("data-unavailable")).toBe(true);
    press("2026-10-17");
    expect(log.seen).toEqual([]);
  });

  it("capability(date-picker.deselectable) clears the value on a second press of its day", () => {
    const log = changeLog();
    open(render(DatePicker, { defaultValue: "2026-10-16", deselectable: true, onChange: log.onChange }));
    press("2026-10-16");
    expect(log.seen.at(-1)?.[0]).toBeNull();
  });

  it("capability(date-picker.range-limits) refuses a range outside minDays/maxDays", () => {
    const log = changeLog();
    open(render(DatePicker, { mode: "range", defaultValue: ["2026-10-12"], minDays: 3, onChange: log.onChange }));
    press("2026-10-13");
    expect(log.seen).toEqual([]);
    press("2026-10-14");
    expect(log.seen.at(-1)?.[0]).toEqual(["2026-10-12", "2026-10-14"]);
  });

  it("capability(date-picker.close-on-select) keeps the panel open when closeOnSelect is off", () => {
    open(render(DatePicker, { defaultValue: "2026-10-16", closeOnSelect: false }));
    press("2026-10-20");
    expect(panel()).not.toBeNull();
  });

  it("capability(date-picker.dismissible) closes on an outside press unless dismissible is off", () => {
    const sticky = render(DatePicker, { defaultValue: "2026-10-16", dismissible: false });
    open(sticky);
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flushSync();
    expect(panel()).not.toBeNull();
    const view = render(DatePicker, { defaultValue: "2026-10-16" });
    open(view);
    const panels = document.querySelectorAll('[data-slot="date-picker-content"]').length;
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flushSync();
    expect(document.querySelectorAll('[data-slot="date-picker-content"]').length).toBe(panels - 1);
  });

  it("capability(date-picker.months) shows two months and steps the panel", () => {
    open(render(DatePicker, { defaultValue: "2026-10-16", months: 2, pageBy: "page" }));
    expect(panel()!.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    expect(panel()!.querySelector('[data-date="2026-11-20"]')).not.toBeNull();
    click(panel()!.querySelector('[data-part="next"]')!);
    expect(panel()!.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(date-picker.formats) formats the panel heading and weekdays", () => {
    open(render(DatePicker, { defaultValue: "2026-10-16", monthFormat: "short", weekdayFormat: "narrow" }));
    expect(panel()!.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(panel()!.querySelector("abbr")?.textContent).toBe("S");
  });

  it("capability(date-picker.placement) positions the panel at the requested side and alignment", () => {
    open(render(DatePicker, { defaultValue: { year: 2026, month: 10, day: 16 }, side: "bottom", align: "end" }));
    flushSync();
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-end");
  });

  it("capability(date-picker.controller) sets the value, focuses and closes through api()", () => {
    const log = changeLog();
    const { target, app } = renderApp(DatePicker, { defaultValue: "2026-10-16", onChange: log.onChange });
    app.api!().setValue!("2026-11-02");
    flushSync();
    expect(log.seen.at(-1)).toEqual(["2026-11-02", { reason: "imperative" }]);
    app.api!().open!();
    flushSync();
    expect(panel()).not.toBeNull();
    app.api!().close!();
    flushSync();
    expect(document.activeElement).toBe(target.querySelector("input"));
  });

  it("capability(date-picker.field-id) puts the id on the field", () => {
    expect(render(DatePicker, { id: "due" }).querySelector("input")?.id).toBe("due");
    expect(render(DatePicker, { id: "stay", mode: "range" }).querySelector("input")?.id).toBe("stay");
  });
});
