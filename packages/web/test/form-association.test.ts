// Form-associated elements submit through ElementInternals. jsdom attaches
// internals without the form-value and validity half, so the test records what
// an element hands those two calls and drives the form callbacks directly.

import { flush } from "@bevelo/core";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import * as elements from "../src/elements";

interface Recorded {
  value: unknown;
  validity: ValidityStateFlags | undefined;
  message: string | undefined;
}

const recorded = new WeakMap<object, Recorded>();

beforeAll(() => {
  const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
  proto.setFormValue = function (this: object, value: unknown) {
    const entry = recorded.get(this) ?? { value: undefined, validity: undefined, message: undefined };
    entry.value = value;
    recorded.set(this, entry);
  };
  proto.setValidity = function (this: object, flags?: ValidityStateFlags, message?: string) {
    const entry = recorded.get(this) ?? { value: undefined, validity: undefined, message: undefined };
    entry.validity = flags;
    entry.message = message;
    recorded.set(this, entry);
  };
});

afterEach(() => {
  document.body.innerHTML = "";
});

function submitted(element: HTMLElement): unknown {
  const internals = (element as unknown as { internals: object }).internals;
  const value = recorded.get(internals)?.value;
  return value instanceof FormData ? value.getAll(element.getAttribute("name") ?? "") : value;
}

function validityOf(element: HTMLElement): Recorded | undefined {
  return recorded.get((element as unknown as { internals: object }).internals);
}

function mount(markup: string): HTMLElement {
  const form = document.createElement("form");
  form.innerHTML = markup;
  document.body.append(form);
  flush();
  return form.firstElementChild as HTMLElement;
}

describe("form association", () => {
  it("declares formAssociated on every input-like element", () => {
    const associated = Object.values(elements)
      .filter((value): value is typeof value & { tag: string; formAssociated: boolean } => typeof value === "function" && "formAssociated" in value)
      .filter((value) => value.formAssociated)
      .map((value) => value.tag)
      .sort();
    expect(associated).toEqual(
      expect.arrayContaining([
        "bevelo-checkbox",
        "bevelo-checkbox-group",
        "bevelo-color-picker",
        "bevelo-date-input",
        "bevelo-file-input",
        "bevelo-input",
        "bevelo-native-select",
        "bevelo-number-input",
        "bevelo-otp-input",
        "bevelo-password-input",
        "bevelo-radio",
        "bevelo-select",
        "bevelo-slider",
        "bevelo-switch",
        "bevelo-textarea",
        "bevelo-time-input",
        "bevelo-token-input",
      ]),
    );
  });

  it("submits the value under the host name and keeps the name off inner controls", () => {
    const input = mount('<bevelo-input name="email" default-value="a@example.com"></bevelo-input>');
    expect(submitted(input)).toBe("a@example.com");
    expect(input.querySelector("input")?.hasAttribute("name")).toBe(false);
  });

  it("submits a checked checkbox's value and nothing when unchecked", () => {
    const checkbox = mount('<bevelo-checkbox name="terms" value="yes" default-checked></bevelo-checkbox>');
    expect(submitted(checkbox)).toBe("yes");
    checkbox.setAttribute("checked", "");
    checkbox.removeAttribute("checked");
    const unchecked = mount('<bevelo-checkbox name="news"></bevelo-checkbox>');
    expect(submitted(unchecked)).toBeNull();
  });

  it("submits one entry per item for list values", () => {
    const group = document.createElement("bevelo-checkbox-group");
    group.setAttribute("name", "fruit");
    group.items = [
      { id: "apple", label: "Apple" },
      { id: "pear", label: "Pear" },
    ];
    group.defaultValue = ["apple", "pear"];
    document.body.append(group);
    flush();
    expect(submitted(group)).toEqual(["apple", "pear"]);
  });

  it("submits dates, times and numbers in their form encodings", () => {
    const date = document.createElement("bevelo-date-input");
    date.defaultValue = { year: 2026, month: 3, day: 4 };
    const time = document.createElement("bevelo-time-input");
    time.defaultValue = { hour: 9, minute: 5 };
    const number = mount('<bevelo-number-input name="qty" default-value="3"></bevelo-number-input>');
    document.body.append(date, time);
    flush();
    expect(submitted(date)).toBe("2026-03-04");
    expect(submitted(time)).toBe("09:05");
    expect(submitted(number)).toBe("3");
  });

  it("restores the defaults on form reset", () => {
    const input = mount('<bevelo-input name="q" default-value="start"></bevelo-input>');
    const control = input.querySelector("input") as HTMLInputElement;
    control.value = "typed";
    control.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    expect(submitted(input)).toBe("typed");
    (input as unknown as { formResetCallback(): void }).formResetCallback();
    flush();
    expect(submitted(input)).toBe("start");
    expect((input.querySelector("input") as HTMLInputElement).value).toBe("start");
  });

  it("disables the control when a fieldset disables the form control", () => {
    const input = mount('<bevelo-input name="q"></bevelo-input>');
    (input as unknown as { formDisabledCallback(disabled: boolean): void }).formDisabledCallback(true);
    flush();
    expect(input.querySelector("input")?.disabled).toBe(true);
    (input as unknown as { formDisabledCallback(disabled: boolean): void }).formDisabledCallback(false);
    flush();
    expect(input.querySelector("input")?.disabled).toBe(false);
  });

  it("reports valueMissing for a required empty value and customError for invalid", () => {
    const group = document.createElement("bevelo-select");
    group.setAttribute("required", "");
    group.options = [{ value: "a", label: "A" }];
    document.body.append(group);
    flush();
    expect(validityOf(group)?.validity).toEqual({ valueMissing: true });

    const invalid = mount('<bevelo-switch name="x" invalid></bevelo-switch>');
    expect(validityOf(invalid)?.validity).toEqual({ customError: true });
  });
});
