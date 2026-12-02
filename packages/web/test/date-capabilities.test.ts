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
