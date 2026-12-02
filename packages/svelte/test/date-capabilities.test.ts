// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import DateInput from "../src/date-input.svelte";
import TimeInput from "../src/time-input.svelte";
import SegmentsHarness from "./date-input-segments-harness.svelte";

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
