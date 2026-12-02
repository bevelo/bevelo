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

    const custom = document.createElement("bevelo-date-input") as HTMLElement & Record<string, unknown>;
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
    const field = document.createElement("bevelo-date-input") as HTMLElement & Record<string, unknown>;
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
