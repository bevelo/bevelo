// What the date and time components do beyond their primitives' options, the
// same way @bevelo/react does it: form carriers, hour cycles, segmented fields,
// calendar selection modes and the picker's composition.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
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
