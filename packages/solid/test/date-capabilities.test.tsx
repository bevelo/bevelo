// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import { For } from "solid-js";
import { DateInput, DateInputSegment, createDateInputController } from "../src/date-input";
import { TimeInput } from "../src/time-input";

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
