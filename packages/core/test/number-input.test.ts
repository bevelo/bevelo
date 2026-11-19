import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  NUMBER_INPUT_BIG_STEPS,
  clampNumber,
  decimalsOf,
  numberInput,
  roundNumber,
} from "../src/components/number-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof numberInput>[0] = {}) {
  const instance = numberInput(options);
  document.body.append(instance.element);
  return instance;
}

type Instance = ReturnType<typeof numberInput>;

const inputOf = (instance: Instance): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

const buttonOf = (instance: Instance, name: "Increase" | "Decrease"): HTMLButtonElement =>
  instance.element.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;

function typeInto(control: HTMLInputElement, text: string): void {
  control.value = text;
  control.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(control: Element, name: string, shiftKey = false): boolean {
  const event = new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true });
  control.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("number-input", () => {
  it("renders one spinbutton and two labelled step buttons", () => {
    const instance = mount();
    const control = inputOf(instance);
    expect(instance.element.tagName).toBe("DIV");
    expect(control.getAttribute("role")).toBe("spinbutton");
    expect(control.getAttribute("inputmode")).toBe("decimal");
    expect(buttonOf(instance, "Decrease").getAttribute("aria-label")).toBe("Decrease");
    expect(buttonOf(instance, "Increase").getAttribute("aria-label")).toBe("Increase");
    expect(instance.element.querySelectorAll("button").length).toBe(2);
  });

  it("starts empty when it has no value and names itself from label", () => {
    const instance = mount({ label: "Quantity" });
    const control = inputOf(instance);
    expect(control.value).toBe("");
    expect(control.hasAttribute("aria-valuenow")).toBe(false);
    expect(control.getAttribute("aria-label")).toBe("Quantity");
    expect(instance.element.getAttribute("data-state")).toBe("empty");
  });

  it("mirrors value, min and max into the input and aria metadata", () => {
    const instance = mount({ defaultValue: 3, min: 1, max: 9, label: "Seats" });
    const control = inputOf(instance);
    expect(control.value).toBe("3");
    expect(control.getAttribute("aria-valuenow")).toBe("3");
    expect(control.getAttribute("aria-valuemin")).toBe("1");
    expect(control.getAttribute("aria-valuemax")).toBe("9");
    expect(instance.element.getAttribute("data-value")).toBe("3");
    expect(instance.element.getAttribute("data-state")).toBe("filled");
  });

  it("omits range metadata and keeps the buttons usable when unbounded", () => {
    const instance = mount({ defaultValue: 500 });
    const control = inputOf(instance);
    expect(control.hasAttribute("aria-valuemin")).toBe(false);
    expect(control.hasAttribute("aria-valuemax")).toBe(false);
    expect(buttonOf(instance, "Increase").disabled).toBe(false);
    expect(buttonOf(instance, "Decrease").disabled).toBe(false);
  });

  it("steps and reports from the increase and decrease buttons", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 2, onValueChange });
    buttonOf(instance, "Increase").click();
    settle();
    expect(instance.api.value()).toBe(3);
    expect(inputOf(instance).value).toBe("3");
    buttonOf(instance, "Decrease").click();
    buttonOf(instance, "Decrease").click();
    settle();
    expect(instance.api.value()).toBe(1);
    expect(onValueChange.mock.calls).toEqual([[3], [2], [1]]);
    expect(document.activeElement).toBe(inputOf(instance));
  });

  it("disables the button that would step past a bound", () => {
    const instance = mount({ defaultValue: 10, min: 0, max: 10 });
    expect(buttonOf(instance, "Increase").disabled).toBe(true);
    expect(buttonOf(instance, "Decrease").disabled).toBe(false);
    instance.update({ defaultValue: 10, value: 0, min: 0, max: 10 });
    settle();
    expect(buttonOf(instance, "Decrease").disabled).toBe(true);
    expect(buttonOf(instance, "Increase").disabled).toBe(false);
  });

  it("steps with ArrowUp and ArrowDown on the field", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 4, onValueChange });
    const control = inputOf(instance);
    control.focus();
    expect(key(control, "ArrowUp")).toBe(true);
    settle();
    expect(instance.api.value()).toBe(5);
    expect(key(control, "ArrowDown")).toBe(true);
    settle();
    expect(instance.api.value()).toBe(4);
    expect(onValueChange).toHaveBeenCalledWith(5);
    expect(onValueChange).toHaveBeenCalledWith(4);
  });

  it("moves ten steps with Shift held", () => {
    const instance = mount({ defaultValue: 50, min: 0, max: 100, step: 2 });
    const control = inputOf(instance);
    control.focus();
    key(control, "ArrowUp", true);
    settle();
    expect(instance.api.value()).toBe(50 + NUMBER_INPUT_BIG_STEPS * 2);
    key(control, "ArrowDown", true);
    settle();
    expect(instance.api.value()).toBe(50);
  });

  it("moves big steps with PageUp and PageDown", () => {
    const instance = mount({ defaultValue: 20, min: 0, max: 100, step: 1 });
    const control = inputOf(instance);
    control.focus();
    key(control, "PageUp");
    settle();
    expect(instance.api.value()).toBe(20 + NUMBER_INPUT_BIG_STEPS);
    key(control, "PageDown");
    key(control, "PageDown");
    settle();
    expect(instance.api.value()).toBe(20 - NUMBER_INPUT_BIG_STEPS);
  });

  it("jumps to the bounds with Home and End", () => {
    const instance = mount({ defaultValue: 5, min: 2, max: 8 });
    const control = inputOf(instance);
    control.focus();
    expect(key(control, "End")).toBe(true);
    settle();
    expect(instance.api.value()).toBe(8);
    expect(key(control, "Home")).toBe(true);
    settle();
    expect(instance.api.value()).toBe(2);
  });

  it("leaves Home and End alone when there is no bound to move to", () => {
    const instance = mount({ defaultValue: 5 });
    const control = inputOf(instance);
    control.focus();
    expect(key(control, "Home")).toBe(false);
    expect(key(control, "End")).toBe(false);
    settle();
    expect(instance.api.value()).toBe(5);
  });

  it("keeps the typed text exactly while focused instead of reformatting", () => {
    const onValueChange = vi.fn();
    const format = (value: number) => `$${value.toFixed(2)}`;
    const instance = mount({ defaultValue: 5, format, onValueChange });
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "$12.");
    settle();
    expect(control.value).toBe("$12.");
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("parses and clamps typed text on Enter, then formats the committed value", () => {
    const onValueChange = vi.fn();
    const format = (value: number) => `$${value.toFixed(2)}`;
    const instance = mount({ defaultValue: 0, min: 0, max: 10, format, onValueChange });
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "12.5");
    expect(key(control, "Enter")).toBe(false);
    settle();
    expect(instance.api.value()).toBe(10);
    expect(control.value).toBe("$10.00");
    expect(onValueChange).toHaveBeenCalledWith(10);
  });

  it("parses and clamps typed text on blur", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 3, min: 0, max: 10, onValueChange });
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "42");
    control.blur();
    settle();
    expect(instance.api.value()).toBe(10);
    expect(control.value).toBe("10");
    expect(onValueChange).toHaveBeenCalledWith(10);
  });

  it("reports undefined for a non-numeric entry without throwing", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 4, onValueChange });
    const control = inputOf(instance);
    control.focus();
    expect(() => typeInto(control, "not a number")).not.toThrow();
    expect(() => key(control, "Enter")).not.toThrow();
    settle();
    expect(onValueChange).toHaveBeenCalledWith(undefined);
    expect(instance.api.value()).toBeUndefined();
    expect(control.value).toBe("");
    expect(control.hasAttribute("aria-valuenow")).toBe(false);
  });

  it("treats an empty entry as no value", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 7, onValueChange });
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "");
    control.blur();
    settle();
    expect(instance.api.value()).toBeUndefined();
    expect(onValueChange).toHaveBeenCalledWith(undefined);
  });

  it("lets a controlled host reject the typed value", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 5, min: 0, max: 10, onValueChange });
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "9");
    key(control, "Enter");
    settle();
    expect(onValueChange).toHaveBeenCalledWith(9);
    expect(instance.api.value()).toBe(5);
    expect(control.value).toBe("5");
  });

  it("follows a controlled value update", () => {
    const instance = mount({ value: 1 });
    instance.update({ value: 12, max: 20 });
    settle();
    expect(inputOf(instance).value).toBe("12");
    expect(inputOf(instance).getAttribute("aria-valuemax")).toBe("20");
  });

  it("uses precision for formatting and custom parse for reading", () => {
    const parse = (text: string) => {
      const cleaned = text.replace(/[^0-9.-]/g, "");
      return cleaned === "" ? undefined : Number(cleaned);
    };
    const instance = mount({ defaultValue: 2.5, precision: 2, step: 0.25, parse });
    expect(inputOf(instance).value).toBe("2.50");
    const control = inputOf(instance);
    control.focus();
    typeInto(control, "abc4");
    key(control, "Enter");
    settle();
    expect(instance.api.value()).toBe(4);
  });

  it("steps in fractions without floating point noise", () => {
    const instance = mount({ defaultValue: 0, step: 0.1, precision: 1 });
    buttonOf(instance, "Increase").click();
    buttonOf(instance, "Increase").click();
    buttonOf(instance, "Increase").click();
    settle();
    expect(instance.api.value()).toBe(0.3);
    expect(inputOf(instance).value).toBe("0.3");
  });

  it("refuses stepping and typing while readOnly but stays focusable", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 5, readOnly: true, onValueChange });
    const control = inputOf(instance);
    expect(control.hasAttribute("readonly")).toBe(true);
    expect(control.hasAttribute("disabled")).toBe(false);
    expect(control.getAttribute("aria-readonly")).toBe("true");
    control.focus();
    expect(document.activeElement).toBe(control);
    key(control, "ArrowUp");
    buttonOf(instance, "Increase").click();
    typeInto(control, "9");
    key(control, "Enter");
    settle();
    expect(instance.api.value()).toBe(5);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("marks itself disabled and refuses every interaction", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 5, disabled: true, onValueChange });
    const control = inputOf(instance);
    expect(control.disabled).toBe(true);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(buttonOf(instance, "Increase").disabled).toBe(true);
    expect(buttonOf(instance, "Decrease").disabled).toBe(true);
    key(control, "ArrowUp");
    buttonOf(instance, "Increase").click();
    typeInto(control, "9");
    key(control, "Enter");
    settle();
    expect(instance.api.value()).toBe(5);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("starts stepping from zero when it has no value yet", () => {
    const instance = mount({ min: 0 });
    buttonOf(instance, "Increase").click();
    settle();
    expect(instance.api.value()).toBe(1);
    expect(inputOf(instance).getAttribute("aria-valuenow")).toBe("1");
  });

  it("exposes value, setValue and step through its api with clamping", () => {
    const instance = mount({ min: 1, max: 5 });
    instance.api.setValue(3);
    settle();
    expect(instance.api.value()).toBe(3);
    expect(inputOf(instance).value).toBe("3");
    instance.api.setValue(99);
    settle();
    expect(instance.api.value()).toBe(5);
    expect(inputOf(instance).value).toBe("5");
    instance.api.step(-10);
    settle();
    expect(instance.api.value()).toBe(1);
    expect(inputOf(instance).value).toBe("1");
    instance.api.setValue(undefined);
    settle();
    expect(instance.api.value()).toBeUndefined();
    expect(inputOf(instance).value).toBe("");
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultValue: 2, label: "Before" });
    const control = inputOf(instance);
    instance.dispose();
    instance.update({ label: "After", disabled: true, max: 5 });
    settle();
    expect(control.getAttribute("aria-label")).toBe("Before");
    expect(control.disabled).toBe(false);
  });

  it("keeps its pure helpers honest", () => {
    expect(clampNumber(5, 1, 3)).toBe(3);
    expect(clampNumber(-5, 1, 3)).toBe(1);
    expect(clampNumber(5, undefined, undefined)).toBe(5);
    expect(decimalsOf(0.1)).toBe(1);
    expect(decimalsOf(2)).toBe(0);
    expect(roundNumber(0.1 + 0.2, 1)).toBe(0.3);
  });
});

describe("number-input hold-to-repeat", () => {
  function press(target: Element, type: string, init: PointerEventInit = {}): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        ...init,
      }),
    );
  }

  it("steps once on press and keeps stepping while held, then stops on release", () => {
    vi.useFakeTimers();
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: 0, onValueChange });
    const increase = buttonOf(instance, "Increase");

    press(increase, "pointerdown");
    settle();
    expect(instance.api.value()).toBe(1);
    expect(increase.hasAttribute("data-repeat-holding")).toBe(true);

    vi.advanceTimersByTime(400);
    settle();
    vi.advanceTimersByTime(60);
    settle();
    expect(instance.api.value()).toBe(3);

    press(increase, "pointerup");
    expect(increase.hasAttribute("data-repeat-holding")).toBe(false);
    vi.advanceTimersByTime(1000);
    settle();
    expect(instance.api.value()).toBe(3);
    vi.useRealTimers();
  });

  it("does not double-step when the pointer click lands after the hold", () => {
    vi.useFakeTimers();
    const instance = mount({ defaultValue: 0 });
    const increase = buttonOf(instance, "Increase");

    press(increase, "pointerdown");
    press(increase, "pointerup");
    // The click a pointer press produces carries detail >= 1; the repeat
    // behaviour already stepped, so the click handler must ignore it.
    increase.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    settle();
    expect(instance.api.value()).toBe(1);
    vi.useRealTimers();
  });

  it("stops repeating when the component is disabled mid-hold", () => {
    vi.useFakeTimers();
    const instance = mount({ defaultValue: 0 });
    const increase = buttonOf(instance, "Increase");

    press(increase, "pointerdown");
    settle();
    expect(instance.api.value()).toBe(1);

    // stepBy re-reads props per tick: flipping disabled makes later ticks no-ops.
    instance.update({ disabled: true });
    vi.advanceTimersByTime(1000);
    settle();
    expect(instance.api.value()).toBe(1);
    press(increase, "pointerup");
    vi.useRealTimers();
  });
});
