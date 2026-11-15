import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CivilDate } from "@ui-kit/date";
import { dateInput } from "../src/components/date-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

function mount(options: Parameters<typeof dateInput>[0] = {}) {
  const instance = dateInput(options);
  document.body.append(instance.element);
  return instance;
}

const control = (instance: ReturnType<typeof dateInput>): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

const pickerButton = (root: Element): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>("button[data-picker-toggle]");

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

describe("date-input rendering", () => {
  it("renders a labelled numeric text field", () => {
    const instance = mount({ label: "Start date" });
    const field = control(instance);
    expect(field.tagName).toBe("INPUT");
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(instance.element.getAttribute("data-state")).toBe("empty");
    expect(field.hasAttribute("aria-invalid")).toBe(false);
  });

  it("shows the default value as ISO and reports it through the api", () => {
    const instance = mount({ defaultValue: date(2024, 3, 5) });
    expect(control(instance).value).toBe("2024-03-05");
    expect(instance.element.getAttribute("data-state")).toBe("filled");
    expect(instance.api.value()).toEqual(date(2024, 3, 5));
  });

  it("renders a picker button that only reports that a panel was requested", () => {
    const onOpenPicker = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({ onOpenPicker, onValueChange });
    const button = pickerButton(instance.element);
    expect(button).not.toBeNull();
    expect(button?.getAttribute("type")).toBe("button");
    button?.click();
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();
    // The panel belongs to date-picker: nothing is rendered here.
    expect(instance.element.querySelector('[role="dialog"]')).toBeNull();
  });

  it("omits the picker button when it is not pickable", () => {
    const instance = mount({ pickable: false });
    expect(pickerButton(instance.element)).toBeNull();
    expect(instance.element.hasAttribute("data-pickable")).toBe(false);
  });

  it("mirrors disabled and readOnly into the control", () => {
    const disabled = mount({ disabled: true });
    expect(control(disabled).hasAttribute("disabled")).toBe(true);
    expect(disabled.element.hasAttribute("data-disabled")).toBe(true);

    const readOnly = mount({ readOnly: true });
    expect(control(readOnly).hasAttribute("readonly")).toBe(true);
    expect(readOnly.element.hasAttribute("data-readonly")).toBe(true);
  });
});

describe("date-input naming", () => {
  it("names the picker button from the field label", () => {
    const instance = mount({ label: "Start date" });
    expect(pickerButton(instance.element)?.getAttribute("aria-label")).toBe(
      "Choose date, Start date",
    );
  });

  it("falls back to a bare Choose date when the field has no label", () => {
    const instance = mount({ label: "" });
    expect(pickerButton(instance.element)?.getAttribute("aria-label")).toBe("Choose date");
  });

  it("lets pickerLabel override the derived name", () => {
    const instance = mount({ label: "Start date", pickerLabel: "Open the calendar" });
    expect(pickerButton(instance.element)?.getAttribute("aria-label")).toBe("Open the calendar");
  });

  it("keeps two date fields distinguishable by their button names", () => {
    const start = mount({ label: "Start date" });
    const end = mount({ label: "End date" });
    expect(pickerButton(start.element)?.getAttribute("aria-label")).not.toBe(
      pickerButton(end.element)?.getAttribute("aria-label"),
    );
  });
});

describe("date-input parsing", () => {
  it("keeps the raw text while typing and commits on blur", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const field = control(instance);
    type(field, "2024-03-05");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field.value).toBe("2024-03-05");
    expect(instance.element.getAttribute("data-state")).toBe("filled");

    blur(field);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange.mock.calls[0]?.[0]).toEqual(date(2024, 3, 5));
    expect(field.value).toBe("2024-03-05");
    expect(instance.api.value()).toEqual(date(2024, 3, 5));
  });

  it("parses the locale's numeric order and normalises to ISO", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange, locale: "en-US" });
    const field = control(instance);
    type(field, "3/5/2024");
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(field.value).toBe("2024-03-05");
  });

  it("reads the numeric order from the locale", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange, locale: "en-GB" });
    const field = control(instance);
    type(field, "05/03/2024");
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(field.value).toBe("2024-03-05");
  });

  it("commits on Enter as well as on blur", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const field = control(instance);
    type(field, "2024-12-31");
    key(field, "Enter");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 12, 31));
  });

  it("reports unparseable text through onInvalid and keeps it visible", () => {
    const onInvalid = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({ onInvalid, onValueChange });
    const field = control(instance);
    type(field, "not a date");
    blur(field);
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(onInvalid).toHaveBeenCalledWith("not a date");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field.value).toBe("not a date");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
  });

  it("refuses a parsed date outside min and max", () => {
    const onInvalid = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({
      onInvalid,
      onValueChange,
      min: date(2024, 3, 10),
      max: date(2024, 3, 20),
    });
    const field = control(instance);
    type(field, "2024-03-05");
    blur(field);
    expect(onInvalid).toHaveBeenCalledWith("2024-03-05");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field.getAttribute("aria-invalid")).toBe("true");

    type(field, "2024-03-15");
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 3, 15));
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });

  it("clears the value when the field is emptied and committed", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: date(2024, 3, 5), onValueChange });
    const field = control(instance);
    type(field, "");
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(undefined);
    expect(instance.api.value()).toBeUndefined();
    expect(instance.element.getAttribute("data-state")).toBe("empty");
  });
});

describe("date-input stepping", () => {
  it("steps a day with the arrows and a week with Shift", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: date(2024, 3, 10), onValueChange });
    const field = control(instance);

    expect(key(field, "ArrowUp")).toBe(true);
    expect(onValueChange).toHaveBeenLastCalledWith(date(2024, 3, 11));
    settle();
    expect(field.value).toBe("2024-03-11");

    key(field, "ArrowDown");
    expect(onValueChange).toHaveBeenLastCalledWith(date(2024, 3, 10));
    key(field, "ArrowUp", { shiftKey: true });
    expect(onValueChange).toHaveBeenLastCalledWith(date(2024, 3, 17));
    key(field, "ArrowDown", { shiftKey: true });
    expect(onValueChange).toHaveBeenLastCalledWith(date(2024, 3, 10));
    expect(instance.api.value()).toEqual(date(2024, 3, 10));
  });

  it("starts stepping from today when there is no value", () => {
    const onValueChange = vi.fn();
    const instance = mount({ today: date(2024, 5, 20), onValueChange });
    key(control(instance), "ArrowUp");
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 5, 21));
  });

  it("clamps stepping at min and max instead of leaving the range", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      defaultValue: date(2024, 3, 20),
      max: date(2024, 3, 20),
      onValueChange,
    });
    const field = control(instance);
    key(field, "ArrowUp");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(instance.api.value()).toEqual(date(2024, 3, 20));
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });

  it("ignores the arrows while disabled or read-only", () => {
    const disabledChange = vi.fn();
    const disabled = mount({ defaultValue: date(2024, 3, 10), disabled: true, onValueChange: disabledChange });
    key(control(disabled), "ArrowUp");
    expect(disabledChange).not.toHaveBeenCalled();

    const readOnlyChange = vi.fn();
    const readOnly = mount({ defaultValue: date(2024, 3, 10), readOnly: true, onValueChange: readOnlyChange });
    key(control(readOnly), "ArrowUp");
    expect(readOnlyChange).not.toHaveBeenCalled();
  });
});

describe("date-input lifecycle", () => {
  it("follows a controlled value update and normalises the text", () => {
    const instance = mount({ value: date(2024, 1, 1) });
    expect(control(instance).value).toBe("2024-01-01");
    instance.update({ value: date(2024, 2, 2) });
    settle();
    expect(control(instance).value).toBe("2024-02-02");
    expect(instance.api.value()).toEqual(date(2024, 2, 2));
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultValue: date(2024, 3, 5), label: "Before" });
    const field = control(instance);
    instance.dispose();
    instance.update({ label: "After", disabled: true, min: date(2024, 3, 10) });
    settle();
    expect(field.getAttribute("aria-label")).toBe("Before");
    expect(field.hasAttribute("disabled")).toBe(false);
    expect(field.value).toBe("2024-03-05");
  });

  it("reports typed text through the api before it is committed", () => {
    const instance = mount({ defaultValue: date(2024, 3, 5) });
    const field = control(instance);
    type(field, "2024-03-0");
    expect(instance.api.text()).toBe("2024-03-0");
    expect(instance.api.value()).toEqual(date(2024, 3, 5));
  });
});