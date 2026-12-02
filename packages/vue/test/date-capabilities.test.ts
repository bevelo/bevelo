// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { DateInput, DateInputSegment, createDateInputController } from "../src/date-input";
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
