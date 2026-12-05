// The number input primitive with no element: its parts, typing and commits,
// keys, steps, the form value, and the text it writes and reads.

import { describe, expect, it, vi } from "vite-plus/test";
import { numberInputPrimitive } from "../src/primitives/number-input";
import {
  numberInputSettings,
  readNumber,
  settleNumber,
  stepNumberInput,
  writeNumber,
} from "../src/primitives/number-input-logic";

const key = (name: string, extra: Record<string, boolean> = {}) => {
  let prevented = false;
  return {
    key: name,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra,
    preventDefault() {
      prevented = true;
    },
    get defaultPrevented() {
      return prevented;
    },
  };
};

const input = (value: string) => ({ target: { value } }) as unknown as Event;

describe("number input logic", () => {
  it("steps on the grid from the minimum and snaps between points", () => {
    const settings = numberInputSettings({ min: 0, step: 0.01 });
    expect(stepNumberInput(1234.5, 3, settings)).toBe(1234.53);
    expect(stepNumberInput(2.005, 1, settings)).toBe(2.01);
    expect(settleNumber(12.345, settings)).toBe(12.35);
    const quantity = numberInputSettings({ min: 1, max: 99 });
    expect(stepNumberInput(1, 1, quantity, "large")).toBe(11);
    expect(stepNumberInput(100, 1, numberInputSettings({ min: 0, max: 1000 }), "small")).toBe(100.1);
    expect(settleNumber(150, quantity)).toBe(99);
  });

  it("writes and reads numbers in a locale and format", () => {
    const usd = { style: "currency", currency: "USD" } as const;
    expect(writeNumber(1234.5, "en-US", usd, 0.01)).toBe("$1,234.50");
    expect(readNumber("$2,000", "en-US", usd)).toBe(2000);
    expect(writeNumber(1234.5, "de-DE", usd, 0.01)).toMatch(/^1\.234,50\s\$$/);
    expect(readNumber("2.000,25", "de-DE", usd)).toBe(2000.25);
    expect(readNumber("１２", "en-US", undefined)).toBe(12);
    expect(readNumber("-", "en-US", undefined)).toBeNull();
    expect(readNumber("12a", "en-US", undefined)).toBeNull();
    expect(readNumber("45%", "en-US", { style: "percent" })).toBe(0.45);
  });
});

describe("number input primitive", () => {
  it("renders a group around a plain text field and two step buttons", () => {
    const instance = numberInputPrimitive({ defaultValue: 1, min: 1, max: 99, label: "Seats", idSeed: "seats" });
    expect(instance.part("root")!.attrs["data-slot"]).toBe("number-input");
    expect(instance.part("group")!.attrs.role).toBe("group");
    const control = instance.part("control")!;
    expect(control.attrs.type).toBe("text");
    expect(control.attrs.role).toBeUndefined();
    expect(control.attrs.value).toBe("1");
    expect(control.attrs.inputmode).toBe("numeric");
    expect(control.attrs["aria-label"]).toBe("Seats");
    const decrement = instance.part("decrement")!;
    expect(decrement.attrs.disabled).toBe(true);
    expect(decrement.attrs["aria-disabled"]).toBe("true");
    expect(decrement.attrs["data-at-bound"]).toBe("");
    expect(decrement.attrs["aria-controls"]).toBe(control.attrs.id);
    expect(instance.part("increment")!.attrs.disabled).toBeUndefined();
    expect(instance.part("input")).toBeUndefined();
  });

  it("follows typing inside the bounds and settles it on commit", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 1, min: 1, max: 99, onChange, onCommit });
    const control = () => instance.part("control")!;
    control().on["input"]!(input("42"));
    expect(onChange).toHaveBeenLastCalledWith(42, expect.objectContaining({ reason: "input-change" }));
    control().on["input"]!(input("150"));
    expect(instance.api.getValue()).toBe(42);
    control().on["focusout"]!(new Event("focusout"));
    expect(control().attrs.value).toBe("99");
    expect(onCommit).toHaveBeenLastCalledWith(99, expect.objectContaining({ reason: "input-commit" }));

    control().on["input"]!(input("2.6"));
    control().on["keydown"]!(key("Enter") as unknown as Event);
    expect(control().attrs.value).toBe("3");
    expect(onCommit).toHaveBeenLastCalledWith(3, expect.anything());
  });

  it("puts text that isn't a number back to the value", () => {
    const instance = numberInputPrimitive({ defaultValue: 5 });
    instance.part("control")!.on["input"]!(input("-"));
    instance.part("control")!.on["focusout"]!(new Event("focusout"));
    expect(instance.part("control")!.attrs.value).toBe("5");
  });

  it("steps with arrows, Page keys, Home and End, and commits as the key comes up", () => {
    const onCommit = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 1, min: 1, max: 99, onCommit });
    const press = (name: string, extra?: Record<string, boolean>) => {
      const event = key(name, extra);
      instance.part("control")!.on["keydown"]!(event as unknown as Event);
      return event;
    };
    expect(press("ArrowUp").defaultPrevented).toBe(true);
    press("ArrowUp", { shiftKey: true });
    expect(instance.api.getValue()).toBe(12);
    press("PageDown");
    expect(instance.api.getValue()).toBe(2);
    press("End");
    expect(instance.api.getValue()).toBe(99);
    expect(onCommit).not.toHaveBeenCalled();
    instance.part("control")!.on["keyup"]!(new Event("keyup"));
    expect(onCommit).toHaveBeenCalledWith(99, expect.objectContaining({ reason: "step-key" }));
    expect(press("ArrowLeft").defaultPrevented).toBe(false);
  });

  it("keeps the value when a change is canceled", () => {
    const instance = numberInputPrimitive({
      defaultValue: 1,
      onChange: (_value, details) => details.cancel(),
    });
    instance.api.increment();
    expect(instance.api.getValue()).toBe(1);
    expect(instance.api.text()).toBe("1");
  });

  it("steps from a keyboard press on a button and commits", () => {
    const onCommit = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 1, onCommit });
    const button = { hasAttribute: () => false };
    instance.part("increment")!.on["click"]!({ detail: 0, currentTarget: button } as unknown as Event);
    expect(onCommit).toHaveBeenCalledWith(2, expect.objectContaining({ reason: "increment-press" }));
    instance.part("increment")!.on["click"]!({ detail: 1, currentTarget: button } as unknown as Event);
    expect(instance.api.getValue()).toBe(2);
  });

  it("submits the number as is and resets to the default", () => {
    const instance = numberInputPrimitive({
      defaultValue: 1234.5,
      step: 0.01,
      name: "amount",
      format: { style: "currency", currency: "USD" },
    });
    expect(instance.part("control")!.attrs.value).toBe("$1,234.50");
    expect(instance.part("control")!.attrs.inputmode).toBe("decimal");
    expect(instance.part("input")!.attrs.value).toBe("1234.5");
    instance.api.setValue(5);
    expect(instance.api.submitted()).toBe("5");
    instance.api.reset();
    expect(instance.api.getValue()).toBe(1234.5);
  });

  it("reports a controlled change and follows the next value", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({ value: 3, onChange });
    instance.api.increment();
    expect(onChange).toHaveBeenCalledWith(4, expect.objectContaining({ reason: "imperative" }));
    expect(instance.get().value).toBe(3);
    instance.update({ value: 4 });
    expect(instance.part("control")!.attrs.value).toBe("4");
    instance.update({ value: null });
    expect(instance.part("control")!.attrs.value).toBe("");
  });

  it("refuses typing and keys while read-only", () => {
    const instance = numberInputPrimitive({ defaultValue: 3, readOnly: true });
    instance.part("control")!.on["keydown"]!(key("ArrowUp") as unknown as Event);
    instance.part("control")!.on["input"]!(input("9"));
    expect(instance.api.getValue()).toBe(3);
    expect(instance.part("control")!.attrs.readonly).toBe(true);
    expect(instance.part("increment")!.attrs.disabled).toBeUndefined();
    expect(instance.part("increment")!.attrs["aria-disabled"]).toBe("true");
  });

  it("keeps the agent contract's text and restore", () => {
    const instance = numberInputPrimitive({ defaultValue: 3, min: 1, max: 8 });
    expect(instance.api.restore("7")).toBe(true);
    expect(instance.api.text()).toBe("7");
    expect(instance.api.restore("nope")).toBe(false);
  });
});
