// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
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
