// What the date and time elements do beyond their primitives' options, the
// same way @bevelo/react does it: form values, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { flush } from "@bevelo/core";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const submittedValues = new WeakMap<object, unknown>();

beforeAll(() => {
  const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
  proto.setFormValue = function (this: object, value: unknown) {
    submittedValues.set(this, value);
  };
  proto.setValidity = function () {};
});

afterEach(() => {
  document.body.innerHTML = "";
});

function submitted(element: HTMLElement): unknown {
  return submittedValues.get((element as unknown as { internals: object }).internals);
}

function mount(markup: string): HTMLElement {
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  document.body.append(holder);
  flush();
  return holder.firstElementChild as HTMLElement;
}

const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flush();
};

describe("time input capabilities", () => {
  it("capability(time-input.form) submits HH:MM:00 under its name and reads HH:MM text", () => {
    const time = mount(
      '<bevelo-time-input name="alarm" required granularity="second" default-value="07:45"></bevelo-time-input>',
    );
    expect(submitted(time)).toBe("07:45:00");
    const changes: unknown[] = [];
    time.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent).detail));
    key(time.querySelectorAll('[data-part="input-segment"]')[1]!, "ArrowUp");
    expect(changes.at(-1)).toEqual({ hour: 7, minute: 46 });
    expect(submitted(time)).toBe("07:46:00");
  });

  it("capability(time-input.hour-cycle) shows a 12-hour clock with the period button", () => {
    const twelve = mount('<bevelo-time-input hour-cycle="12" default-value="15:05"></bevelo-time-input>');
    expect(twelve.querySelector<HTMLInputElement>('[data-part="input-segment"]')?.value).toBe("3");
    expect(twelve.querySelector('[data-part="period"]')?.textContent).toBe("PM");
    const day = mount('<bevelo-time-input hour-cycle="24" default-value="15:05"></bevelo-time-input>');
    expect(day.querySelector<HTMLInputElement>('[data-part="input-segment"]')?.value).toBe("15");
    expect(day.querySelector('[data-part="period"]')).toBeNull();
  });
});

describe("date input capabilities", () => {
  const segmentsOf = (root: Element) => [
    ...root.querySelectorAll<HTMLInputElement>('input[data-slot="date-input-segment"]'),
  ];

  it("capability(date-input.segmented) types and steps a date-time segment by segment", () => {
    const field = mount(
      '<bevelo-date-input label="Departs" granularity="minute" hour-cycle="24" default-value="2026-11-02T14:30"></bevelo-date-input>',
    );
    const changes: unknown[] = [];
    field.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent).detail));
    const group = field.querySelector('[role="group"]')!;
    expect(group.getAttribute("data-state")).toBe("filled");
    expect(segmentsOf(field).map((node) => node.getAttribute("data-type"))).toEqual([
      "month",
      "day",
      "year",
      "hour",
      "minute",
    ]);
    key(segmentsOf(field)[3]!, "ArrowUp");
    expect(changes.at(-1)).toBe("2026-11-02T15:30");
    key(segmentsOf(field)[1]!, "0");
    key(segmentsOf(field)[1]!, "9");
    expect(changes.at(-1)).toBe("2026-11-09T15:30");
    expect(document.activeElement).toBe(segmentsOf(field)[2]);

    const custom = document.createElement("bevelo-date-input") as unknown as HTMLElement & Record<string, unknown>;
    custom.setAttribute("granularity", "day");
    custom.renderSegment = ({ element }: { element: { attrs?: Record<string, unknown> } }) => ({
      ...element,
      attrs: { ...element.attrs, class: "custom" },
    });
    document.body.append(custom);
    flush();
    expect(custom.querySelectorAll("input.custom").length).toBe(3);
  });

  it("capability(date-input.form) submits the ISO text under its name", () => {
    const field = mount('<bevelo-date-input name="due" required default-value="2026-03-04"></bevelo-date-input>');
    expect(submitted(field)).toBe("2026-03-04");
  });

  it("capability(date-input.unavailable) marks an unavailable day invalid", () => {
    const field = document.createElement("bevelo-date-input") as unknown as HTMLElement & Record<string, unknown>;
    field.unavailable = { weekday: [0, 6] };
    field.setAttribute("default-value", "2026-11-01");
    document.body.append(field);
    flush();
    expect(field.querySelector('[role="group"]')?.getAttribute("aria-invalid")).toBe("true");
  });

  it("capability(date-input.controller) sets, clears and focuses through the element's api", () => {
    const field = mount('<bevelo-date-input name="due" granularity="day"></bevelo-date-input>');
    const changes: unknown[] = [];
    field.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent).detail));
    const api = (field as unknown as { api: Record<string, (...args: unknown[]) => unknown> }).api;
    api.setValue!("2026-05-06");
    flush();
    expect(changes.at(-1)).toBe("2026-05-06");
    expect(api.value!()).toEqual({ year: 2026, month: 5, day: 6 });
    api.focus!("year");
    expect(document.activeElement?.getAttribute("data-type")).toBe("year");
    api.clear!();
    flush();
    expect(changes.at(-1)).toBeNull();

    const plain = mount("<bevelo-date-input></bevelo-date-input>");
    (plain as unknown as { api: { focus(): void } }).api.focus();
    expect(document.activeElement?.tagName).toBe("INPUT");
  });
});

type Scripted = HTMLElement & Record<string, unknown>;
const dayOf = (root: ParentNode, iso: string) => root.querySelector<HTMLElement>(`[data-date="${iso}"]`)!;
const click = (node: Element): void => {
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
};
function calendar(props: Record<string, unknown>, attributes: Record<string, string> = {}) {
  const element = document.createElement("bevelo-calendar") as unknown as Scripted;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  Object.assign(element, props);
  const seen: unknown[] = [];
  element.addEventListener("bevelo-change", (event) => seen.push((event as CustomEvent).detail));
  document.body.append(element);
  flush();
  return { element, seen };
}

describe("calendar capabilities", () => {
  it("capability(calendar.mode) selects ranges and sets with reasons, previews and restores on Escape", () => {
    const { element, seen } = calendar({ defaultValue: ["2026-10-12", "2026-10-14"] }, { mode: "range" });
    expect(dayOf(element, "2026-10-12").hasAttribute("data-range-start")).toBe(true);
    expect(dayOf(element, "2026-10-13").hasAttribute("data-in-range")).toBe(true);
    click(dayOf(element, "2026-10-20"));
    expect(seen.at(-1)).toEqual({ value: ["2026-10-20"], reason: "day-press" });
    dayOf(element, "2026-10-22").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    flush();
    expect(dayOf(element, "2026-10-21").hasAttribute("data-range-middle")).toBe(true);
    element.firstElementChild!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flush();
    expect(seen.at(-1)).toEqual({ value: ["2026-10-12", "2026-10-14"], reason: "escape" });
    const set = calendar({ defaultValue: ["2026-10-01"] }, { mode: "multiple" });
    click(dayOf(set.element, "2026-10-03"));
    expect((set.seen.at(-1) as { value: unknown }).value).toEqual(["2026-10-01", "2026-10-03"]);
  });

  it("capability(calendar.unavailable) refuses unavailable days and restarts ranges that span one", () => {
    const { element, seen } = calendar({ defaultValue: ["2026-10-12"], unavailable: { weekday: [0, 6] } }, { mode: "range" });
    expect(dayOf(element, "2026-10-17").hasAttribute("data-unavailable")).toBe(true);
    click(dayOf(element, "2026-10-17"));
    expect(seen).toEqual([]);
    click(dayOf(element, "2026-10-20"));
    expect((seen.at(-1) as { value: unknown }).value).toEqual(["2026-10-20"]);
  });

  it("capability(calendar.deselectable) clears the selected day on a second press", () => {
    const { element, seen } = calendar({ defaultValue: "2026-10-12" }, { deselectable: "" });
    click(dayOf(element, "2026-10-12"));
    expect(seen).toEqual([{ value: undefined, reason: "day-press" }]);
  });

  it("capability(calendar.range-limits) refuses ranges shorter than minDays or longer than maxDays", () => {
    const { element, seen } = calendar({ defaultValue: ["2026-10-12"] }, { mode: "range", "min-days": "3", "max-days": "5" });
    click(dayOf(element, "2026-10-13"));
    click(dayOf(element, "2026-10-20"));
    expect(seen).toEqual([]);
    click(dayOf(element, "2026-10-15"));
    expect((seen.at(-1) as { value: unknown }).value).toEqual(["2026-10-12", "2026-10-15"]);
  });

  it("capability(calendar.months) shows several months and pages by all of them", () => {
    const { element } = calendar({ defaultMonth: { year: 2026, month: 10, day: 1 } }, { months: "2", "page-by": "page" });
    expect(element.querySelectorAll('[role="grid"]').length).toBe(2);
    expect(element.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    click(element.querySelector('[data-part="next"]')!);
    expect(element.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(calendar.formats) formats the heading and the weekday headers", () => {
    const { element } = calendar({ defaultMonth: { year: 2026, month: 10, day: 1 } }, { "month-format": "short", "weekday-format": "narrow" });
    expect(element.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(element.querySelector("abbr")?.textContent).toBe("S");
  });

  it("capability(calendar.controller) sets the value, the month and the focus through the element's api", () => {
    const { element, seen } = calendar({ defaultMonth: { year: 2026, month: 1, day: 1 } }, { mode: "single" });
    const api = element.api as Record<string, (...args: unknown[]) => unknown>;
    api.setValue!("2026-03-05");
    expect(seen.at(-1)).toEqual({ value: "2026-03-05", reason: "imperative" });
    api.setMonth!("2026-03-01");
    flush();
    expect(element.querySelector("h2")?.textContent).toBe("March 2026");
    api.focus!("2026-05-09");
    expect(api.focusedDate!()).toEqual({ year: 2026, month: 5, day: 9 });
  });

  it("capability(calendar.parts) renders the heading, weekdays and days through render properties", () => {
    const { element, seen } = calendar({
      defaultValue: "2026-10-16",
      renderHeading: ({ label }: { label: string }) => `Shown: ${label}`,
      renderWeekday: ({ label }: { label: string }) => ({ tag: "b", children: [label] }),
      renderDay: (state: { selected: boolean; label: string }) => (state.selected ? `[${state.label}]` : state.label),
    });
    expect(element.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(element.querySelector("b")?.textContent).toBe("Sun");
    expect(dayOf(element, "2026-10-16").textContent).toBe("[16]");
    click(dayOf(element, "2026-10-20"));
    expect((seen.at(-1) as { value: unknown }).value).toBe("2026-10-20");
    expect(dayOf(element, "2026-10-20").textContent).toBe("[20]");
  });
});

describe("date picker capabilities", () => {
  function picker(props: Record<string, unknown>, attributes: Record<string, string> = {}) {
    const element = document.createElement("bevelo-date-picker") as unknown as Scripted;
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    Object.assign(element, props);
    const seen: unknown[] = [];
    element.addEventListener("bevelo-change", (event) => seen.push((event as CustomEvent).detail));
    document.body.append(element);
    flush();
    return { element, seen };
  }
  const open = (element: Element): void => {
    element.querySelector<HTMLElement>('[data-slot="date-picker-trigger"]')!.click();
    flush();
  };
  const panel = () => [...document.querySelectorAll<HTMLElement>('[data-slot="date-picker-content"]')].at(-1) ?? null;
  const press = (iso: string): void => click(panel()!.querySelector(`[data-date="${iso}"]`)!);

  it("capability(date-picker.parts) renders the hint, heading and days through render properties", () => {
    const { element, seen } = picker(
      {
        renderHint: ({ example }: { example: string }) => `Format: ${example}`,
        renderHeading: ({ label }: { label: string }) => `Shown: ${label}`,
        renderDay: (state: { selected: boolean; label: string }) => (state.selected ? `[${state.label}]` : state.label),
      },
      { "default-value": "2026-10-16" },
    );
    expect(element.querySelector('[data-part="hint"]')?.textContent).toBe("Format: MM/DD/YYYY");
    open(element);
    expect(panel()!.querySelector("h2")?.textContent).toBe("Shown: October 2026");
    expect(panel()!.querySelector('[data-date="2026-10-16"]')?.textContent).toBe("[16]");
    press("2026-10-20");
    expect(seen.at(-1)).toEqual({ value: "2026-10-20", reason: "day-press" });
  });

  it("capability(date-picker.range) picks a range in two fields and submits both ends", () => {
    const { element, seen } = picker({}, { mode: "range", "start-name": "in", "end-name": "out" });
    const [start, end] = [...element.querySelectorAll<HTMLInputElement>('input[data-slot="date-picker-input"]')];
    start!.value = "2026-10-12";
    start!.dispatchEvent(new Event("input", { bubbles: true }));
    start!.dispatchEvent(new FocusEvent("blur"));
    flush();
    expect(seen.at(-1)).toEqual({ value: ["2026-10-12"], reason: "input" });
    open(element);
    press("2026-10-15");
    expect(seen.at(-1)).toEqual({ value: ["2026-10-12", "2026-10-15"], reason: "day-press" });
    expect(element.querySelectorAll<HTMLInputElement>('input[data-slot="date-picker-input"]')[1]!.value).toBe("2026-10-15");
    expect(end).toBeDefined();
    expect(element.querySelector<HTMLInputElement>('input[name="in"]')?.value).toBe("2026-10-12");
    expect(element.querySelector<HTMLInputElement>('input[name="out"]')?.value).toBe("2026-10-15");
  });

  it("capability(date-picker.unavailable) refuses unavailable days in the panel", () => {
    const { element, seen } = picker({ unavailable: { weekday: [0, 6] } }, { "default-value": "2026-10-16" });
    open(element);
    expect(panel()!.querySelector('[data-date="2026-10-17"]')?.hasAttribute("data-unavailable")).toBe(true);
    press("2026-10-17");
    expect(seen).toEqual([]);
  });

  it("capability(date-picker.deselectable) clears the value on a second press of its day", () => {
    const { element, seen } = picker({}, { "default-value": "2026-10-16", deselectable: "" });
    open(element);
    press("2026-10-16");
    expect(seen.at(-1)).toEqual({ value: null, reason: "day-press" });
  });

  it("capability(date-picker.range-limits) refuses a range outside minDays/maxDays", () => {
    const { element, seen } = picker({}, { mode: "range", "default-value": "2026-10-12", "min-days": "3" });
    open(element);
    press("2026-10-13");
    expect(seen).toEqual([]);
    press("2026-10-14");
    expect(seen.at(-1)).toEqual({ value: ["2026-10-12", "2026-10-14"], reason: "day-press" });
  });

  it("capability(date-picker.close-on-select) keeps the panel open when close-on-select is false", () => {
    const { element } = picker({}, { "default-value": "2026-10-16", "close-on-select": "false" });
    open(element);
    press("2026-10-20");
    expect(panel()).not.toBeNull();
  });

  it("capability(date-picker.dismissible) closes on an outside press unless dismissible is false", () => {
    const sticky = picker({}, { "default-value": "2026-10-16", dismissible: "false" });
    open(sticky.element);
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    expect(panel()).not.toBeNull();
    sticky.element.remove();
    flush();
    const closing = picker({}, { "default-value": "2026-10-16" });
    open(closing.element);
    expect(panel()).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    expect(panel()).toBeNull();
  });

  it("capability(date-picker.months) shows two months and steps the panel", () => {
    const { element } = picker({}, { "default-value": "2026-10-16", months: "2", "page-by": "page" });
    open(element);
    expect(panel()!.querySelector("h2")?.textContent).toBe("October 2026 – November 2026");
    expect(panel()!.querySelector('[data-date="2026-11-20"]')).not.toBeNull();
    click(panel()!.querySelector('[data-part="next"]')!);
    expect(panel()!.querySelector("h2")?.textContent).toBe("December 2026 – January 2027");
  });

  it("capability(date-picker.formats) formats the panel heading and weekdays", () => {
    const { element } = picker({}, { "default-value": "2026-10-16", "month-format": "short", "weekday-format": "narrow" });
    open(element);
    expect(panel()!.querySelector("h2")?.textContent).toBe("Oct 2026");
    expect(panel()!.querySelector("abbr")?.textContent).toBe("S");
  });

  it("capability(date-picker.placement) positions the panel at the requested side and alignment", () => {
    const { element } = picker({ defaultValue: { year: 2026, month: 10, day: 16 } }, { side: "bottom", align: "end" });
    open(element);
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-end");
  });

  it("capability(date-picker.controller) sets the value, focuses and closes through the element's api", () => {
    const { element, seen } = picker({}, { "default-value": "2026-10-16" });
    const api = element.api as Record<string, (...args: unknown[]) => unknown>;
    api.setValue!("2026-11-02");
    flush();
    expect(seen.at(-1)).toEqual({ value: "2026-11-02", reason: "imperative" });
    api.open!();
    flush();
    expect(panel()).not.toBeNull();
    api.close!();
    flush();
    expect(document.activeElement).toBe(element.querySelector("input"));
  });
});
