import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { timeInput } from "../src/components/time-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof timeInput>[0] = {}) {
  const instance = timeInput(options);
  document.body.append(instance.element);
  return instance;
}

const inputs = (instance: ReturnType<typeof timeInput>): HTMLInputElement[] => [
  ...instance.element.querySelectorAll<HTMLInputElement>("input"),
];

const fields = (instance: ReturnType<typeof timeInput>): {
  hour: HTMLInputElement;
  minute: HTMLInputElement;
} => {
  const [hour, minute] = inputs(instance);
  return { hour: hour as HTMLInputElement, minute: minute as HTMLInputElement };
};

const hourField = (instance: ReturnType<typeof timeInput>): HTMLInputElement =>
  fields(instance).hour;
const minuteField = (instance: ReturnType<typeof timeInput>): HTMLInputElement =>
  fields(instance).minute;
const onlyField = (instance: ReturnType<typeof timeInput>): HTMLInputElement =>
  inputs(instance)[0] as HTMLInputElement;

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(input: Element, name: string, mods: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...mods,
  });
  input.dispatchEvent(event);
  return event.defaultPrevented;
}

function blur(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("blur"));
  settle();
}

describe("time-input rendering", () => {
  it("renders two labelled spinbuttons with their ranges", () => {
    const instance = mount({ label: "Meeting time" });
    const { hour, minute } = fields(instance);
    expect(hour.getAttribute("role")).toBe("spinbutton");
    expect(minute.getAttribute("role")).toBe("spinbutton");
    expect(hour.getAttribute("aria-label")).toBe("Hour");
    expect(minute.getAttribute("aria-label")).toBe("Minute");
    expect(hour.getAttribute("aria-valuemin")).toBe("0");
    expect(hour.getAttribute("aria-valuemax")).toBe("23");
    expect(minute.getAttribute("aria-valuemin")).toBe("0");
    expect(minute.getAttribute("aria-valuemax")).toBe("59");
    expect(instance.element.getAttribute("role")).toBe("group");
    expect(instance.element.getAttribute("aria-label")).toBe("Meeting time");
  });

  it("starts empty with no aria-valuenow until there is a value", () => {
    const instance = mount();
    for (const field of inputs(instance)) {
      expect(field.value).toBe("");
      expect(field.hasAttribute("aria-valuenow")).toBe(false);
    }
    expect(instance.element.getAttribute("data-state")).toBe("empty");
    expect(instance.api.value()).toBeUndefined();
  });

  it("shows the default value in both fields and in ARIA", () => {
    const instance = mount({ defaultValue: { hour: 9, minute: 5 } });
    const { hour, minute } = fields(instance);
    expect(hour.value).toBe("9");
    expect(minute.value).toBe("5");
    expect(hour.getAttribute("aria-valuenow")).toBe("9");
    expect(minute.getAttribute("aria-valuenow")).toBe("5");
    expect(instance.element.getAttribute("data-state")).toBe("filled");
    expect(instance.api.value()).toEqual({ hour: 9, minute: 5 });
  });

  it("exposes the minute step on the root", () => {
    expect(mount({ minuteStep: 15 }).element.getAttribute("data-step")).toBe("15");
    expect(mount({ minuteStep: 7 }).element.getAttribute("data-step")).toBe("1");
  });
});

describe("time-input stepping", () => {
  it("steps the hour with the arrows and reports each change", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: { hour: 10, minute: 30 }, onValueChange });
    expect(key(hourField(instance), "ArrowUp")).toBe(true);
    expect(onValueChange).toHaveBeenLastCalledWith({ hour: 11, minute: 30 });
    key(hourField(instance), "ArrowDown");
    expect(onValueChange).toHaveBeenLastCalledWith({ hour: 10, minute: 30 });
    expect(instance.api.value()).toEqual({ hour: 10, minute: 30 });
  });

  it("wraps the hour at 24", () => {
    const late = mount({ defaultValue: { hour: 23, minute: 30 } });
    key(hourField(late), "ArrowUp");
    expect(late.api.value()).toEqual({ hour: 0, minute: 30 });
    settle();
    expect(hourField(late).value).toBe("0");

    const early = mount({ defaultValue: { hour: 0, minute: 15 } });
    key(hourField(early), "ArrowDown");
    expect(early.api.value()).toEqual({ hour: 23, minute: 15 });
  });

  it("steps minutes by minuteStep and wraps at 60", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      defaultValue: { hour: 10, minute: 50 },
      minuteStep: 5,
      onValueChange,
    });
    key(minuteField(instance), "ArrowUp");
    expect(onValueChange).toHaveBeenLastCalledWith({ hour: 10, minute: 55 });
    key(minuteField(instance), "ArrowUp");
    expect(onValueChange).toHaveBeenLastCalledWith({ hour: 10, minute: 0 });

    const zero = mount({ defaultValue: { hour: 10, minute: 0 }, minuteStep: 15 });
    key(minuteField(zero), "ArrowDown");
    expect(zero.api.value()).toEqual({ hour: 10, minute: 45 });
  });

  it("falls back to a step of one for unsupported minuteStep values", () => {
    const instance = mount({ defaultValue: { hour: 10, minute: 10 }, minuteStep: 7 });
    key(minuteField(instance), "ArrowUp");
    expect(instance.api.value()).toEqual({ hour: 10, minute: 11 });
  });
});

describe("time-input typing", () => {
  it("reports only when both fields parse", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    type(hourField(instance), "9");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    type(minuteField(instance), "30");
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith({ hour: 9, minute: 30 });
    expect(instance.api.value()).toEqual({ hour: 9, minute: 30 });
  });

  it("does not report an out-of-range minute until the field is committed", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: { hour: 9, minute: 0 }, onValueChange });
    type(minuteField(instance), "99");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(minuteField(instance).getAttribute("data-invalid")).toBe("");

    blur(minuteField(instance));
    expect(onValueChange).toHaveBeenCalledWith({ hour: 9, minute: 59 });
    expect(minuteField(instance).value).toBe("59");
  });

  it("clamps typed values when the fields lose focus", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    type(hourField(instance), "99");
    type(minuteField(instance), "99");
    blur(hourField(instance));
    expect(onValueChange).toHaveBeenCalledWith({ hour: 23, minute: 59 });
    expect(hourField(instance).value).toBe("23");
    expect(minuteField(instance).value).toBe("59");
  });

  it("reports undefined when both fields are cleared and committed", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: { hour: 9, minute: 30 }, onValueChange });
    type(hourField(instance), "");
    type(minuteField(instance), "");
    blur(hourField(instance));
    expect(onValueChange).toHaveBeenCalledWith(undefined);
    expect(instance.api.value()).toBeUndefined();
    expect(instance.element.getAttribute("data-state")).toBe("empty");
  });

  it("accepts a two-digit hour without losing it while typing", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    type(hourField(instance), "09");
    type(minuteField(instance), "05");
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith({ hour: 9, minute: 5 });
    expect(hourField(instance).value).toBe("09");
  });
});

describe("time-input hour12", () => {
  it("shows a 12-hour hour with an AM/PM value text", () => {
    const afternoon = mount({ defaultValue: { hour: 13, minute: 5 }, hour12: true });
    const { hour, minute } = fields(afternoon);
    expect(hour.value).toBe("1");
    expect(hour.getAttribute("aria-valuemin")).toBe("1");
    expect(hour.getAttribute("aria-valuemax")).toBe("12");
    expect(hour.getAttribute("aria-valuenow")).toBe("1");
    expect(hour.getAttribute("aria-valuetext")).toBe("1 PM");
    expect(minute.value).toBe("5");
    expect(afternoon.api.value()).toEqual({ hour: 13, minute: 5 });

    const midnight = mount({ defaultValue: { hour: 0, minute: 0 }, hour12: true });
    expect(hourField(midnight).value).toBe("12");
    expect(hourField(midnight).getAttribute("aria-valuetext")).toBe("12 AM");
  });

  it("interprets a typed 12-hour number in the current period", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: { hour: 13, minute: 5 }, hour12: true, onValueChange });
    type(hourField(instance), "12");
    settle();
    expect(onValueChange).toHaveBeenCalledWith({ hour: 12, minute: 5 });
    expect(hourField(instance).getAttribute("aria-valuetext")).toBe("12 PM");
  });

  it("steps the underlying 24-hour value so the period can change", () => {
    const instance = mount({ defaultValue: { hour: 11, minute: 30 }, hour12: true });
    key(hourField(instance), "ArrowUp");
    expect(instance.api.value()).toEqual({ hour: 12, minute: 30 });
    settle();
    expect(hourField(instance).getAttribute("aria-valuetext")).toBe("12 PM");
    key(hourField(instance), "ArrowUp");
    expect(instance.api.value()).toEqual({ hour: 13, minute: 30 });
  });
});

describe("time-input single field", () => {
  it("renders one labelled text field that spells the time", () => {
    const instance = mount({ singleField: true, label: "Alarm", defaultValue: { hour: 9, minute: 5 } });
    const field = onlyField(instance);
    expect(inputs(instance)).toHaveLength(1);
    expect(field.getAttribute("aria-label")).toBe("Alarm");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.value).toBe("9:05");
    expect(field.hasAttribute("role")).toBe(false);
  });

  it("parses a typed time on commit and normalises the text", () => {
    const onValueChange = vi.fn();
    const instance = mount({ singleField: true, onValueChange });
    const field = onlyField(instance);
    type(field, "14:45");
    expect(onValueChange).not.toHaveBeenCalled();
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith({ hour: 14, minute: 45 });
    expect(field.value).toBe("14:45");
  });

  it("spells and parses a 12-hour time when hour12 is on", () => {
    const instance = mount({ singleField: true, hour12: true, defaultValue: { hour: 13, minute: 5 } });
    const field = onlyField(instance);
    expect(field.value).toBe("1:05 PM");

    const onValueChange = vi.fn();
    const other = mount({ singleField: true, hour12: true, onValueChange });
    const otherField = onlyField(other);
    type(otherField, "12:30 AM");
    blur(otherField);
    expect(onValueChange).toHaveBeenCalledWith({ hour: 0, minute: 30 });
    expect(otherField.value).toBe("12:30 AM");
  });

  it("steps minutes with arrows and hours with Shift", () => {
    const instance = mount({ singleField: true, defaultValue: { hour: 9, minute: 58 } });
    const field = onlyField(instance);
    key(field, "ArrowUp");
    expect(instance.api.value()).toEqual({ hour: 9, minute: 59 });
    key(field, "ArrowUp");
    expect(instance.api.value()).toEqual({ hour: 9, minute: 0 });
    key(field, "ArrowUp", { shiftKey: true });
    expect(instance.api.value()).toEqual({ hour: 10, minute: 0 });
  });

  it("restores the value in effect when the typed text cannot be parsed", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      singleField: true,
      defaultValue: { hour: 7, minute: 30 },
      onValueChange,
    });
    const field = onlyField(instance);
    type(field, "half past");
    blur(field);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field.value).toBe("7:30");
  });
});

describe("time-input state", () => {
  it("mirrors disabled and readOnly into both fields", () => {
    const disabled = mount({ disabled: true });
    for (const field of inputs(disabled)) {
      expect(field.hasAttribute("disabled")).toBe(true);
    }
    expect(disabled.element.getAttribute("aria-disabled")).toBe("true");
    expect(disabled.element.hasAttribute("data-disabled")).toBe(true);

    const readOnly = mount({ readOnly: true, defaultValue: { hour: 1, minute: 2 } });
    for (const field of inputs(readOnly)) {
      expect(field.hasAttribute("readonly")).toBe(true);
    }
    expect(key(hourField(readOnly), "ArrowUp")).toBe(true);
    expect(readOnly.api.value()).toEqual({ hour: 1, minute: 2 });
  });

  it("ignores interaction while disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ disabled: true, onValueChange });
    key(hourField(instance), "ArrowUp");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(instance.api.value()).toBeUndefined();
    expect(hourField(instance).value).toBe("");
  });

  it("follows a controlled value update", () => {
    const instance = mount({ value: { hour: 8, minute: 0 } });
    expect(hourField(instance).value).toBe("8");
    instance.update({ value: { hour: 17, minute: 30 } });
    settle();
    expect(hourField(instance).value).toBe("17");
    expect(minuteField(instance).value).toBe("30");
    expect(instance.api.value()).toEqual({ hour: 17, minute: 30 });
  });

  it("reports undefined through the api while one field is invalid", () => {
    const instance = mount({ defaultValue: { hour: 9, minute: 30 } });
    type(hourField(instance), "x");
    settle();
    expect(instance.api.value()).toBeUndefined();
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultValue: { hour: 8, minute: 0 } });
    instance.dispose();
    instance.update({ value: { hour: 20, minute: 0 }, disabled: true });
    settle();
    expect(hourField(instance).value).toBe("8");
    expect(hourField(instance).hasAttribute("disabled")).toBe(false);
  });
});