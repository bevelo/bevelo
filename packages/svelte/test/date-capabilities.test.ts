// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import TimeInput from "../src/time-input.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function render(component: unknown, props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as typeof TimeInput, { target, props }) as never);
  flushSync();
  return target;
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
