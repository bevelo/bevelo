// The four select/numeric primitives on the headless kernel: state, attributes,
// listeners, controlled fields and the form carrier — with no element anywhere.
//
// The view-based component tests (native-select.test.ts, time-input.test.ts,
// number-input.test.ts, otp-input.test.ts) stay where they are: they prove the
// DOM the legacy path still ships. These prove the kernel half.

import { describe, expect, it, vi } from "vite-plus/test";
import { nativeSelectPrimitive, nativeSelectPrompt } from "../src/primitives/native-select";
import { timeInputPrimitive } from "../src/primitives/time-input";
import { numberInputPrimitive } from "../src/primitives/number-input";
import { otpInputPrimitive } from "../src/primitives/otp-input";

/** A change/input event whose target carries a value, without a DOM element. */
function valueEvent(value: string): Event {
  return { target: { value } } as unknown as Event;
}

/** A keydown whose default can be recorded. */
interface FakeKey {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  preventDefault(): void;
}

function keydown(key: string, shiftKey = false): FakeKey {
  const event: FakeKey = {
    key,
    shiftKey,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

/** A click whose detail can be recorded (0 is keyboard/programmatic). */
function click(detail: number): MouseEvent {
  return { detail, preventDefault() {} } as unknown as MouseEvent;
}

const countries = [
  { value: "gb", label: "United Kingdom" },
  { value: "fr", label: "France" },
];

describe("native-select primitive", () => {
  it("starts from defaultValue and publishes the frame, caption and control", () => {
    const instance = nativeSelectPrimitive({
      options: countries,
      label: "Country",
      placeholder: "Choose",
      required: true,
      defaultValue: "gb",
      name: "country",
      describedBy: "country-hint",
    });
    expect(instance.get().value).toBe("gb");
    expect(instance.get().labelled).toBe(true);

    const root = instance.part("root")!;
    expect(root.tag).toBe("div");
    expect(root.attrs["data-slot"]).toBe("native-select-wrapper");
    expect(root.attrs["data-size"]).toBe("default");

    const select = instance.part("select")!;
    expect(select.tag).toBe("select");
    expect(select.attrs.id).toBe(instance.get().controlId);
    expect(select.attrs.name).toBe("country");
    expect(select.attrs.required).toBe(true);
    expect(select.attrs["aria-describedby"]).toBe("country-hint");
    expect(select.attrs["data-slot"]).toBe("native-select");
    expect(select.attrs.value).toBe("gb");

    const label = instance.part("label")!;
    expect(label.tag).toBe("label");
    expect(label.attrs["for"]).toBe(instance.get().controlId);
    expect(label.attrs["data-slot"]).toBe("native-select-label");
    expect(label.attrs["data-part"]).toBe("label");
    expect(label.attrs["data-required"]).toBe("");

    const marker = instance.part("required-marker")!;
    expect(marker.tag).toBe("span");
    expect(marker.attrs["aria-hidden"]).toBe("true");
    expect(marker.attrs["data-required-marker"]).toBe("");

    const icon = instance.part("icon")!;
    expect(icon.tag).toBe("span");
    expect(icon.attrs["aria-hidden"]).toBe("true");
    expect(icon.attrs["data-part"]).toBe("icon");
  });

  it("hides the caption parts when the host gives no label", () => {
    const instance = nativeSelectPrimitive({ options: countries });
    expect(instance.get().labelled).toBe(false);
    expect(instance.part("label")).toBeUndefined();
    expect(instance.part("required-marker")).toBeUndefined();
    expect(instance.part("root")).not.toBeUndefined();
    // The caption can appear later: the root is a div in either shape, so there
    // is no element to replace.
    instance.update({ label: "Country" });
    expect(instance.get().labelled).toBe(true);
    expect(instance.part("label")!.attrs["for"]).toBe(instance.get().controlId);
    instance.update({ label: "" });
    expect(instance.part("label")).toBeUndefined();
  });

  it("seeds the id from the adapter and lets a host id win", () => {
    const seeded = nativeSelectPrimitive({ idSeed: "R1", label: "Country" });
    expect(seeded.get().controlId).toBe("ui-kit-native-select-R1");
    const host = nativeSelectPrimitive({ idSeed: "R1", id: "country" });
    expect(host.get().controlId).toBe("country");
    const first = nativeSelectPrimitive({});
    const second = nativeSelectPrimitive({});
    expect(first.get().controlId).not.toBe(second.get().controlId);
  });

  it("keeps its own value and reports the one the browser produced", () => {
    const onChange = vi.fn();
    const instance = nativeSelectPrimitive({ options: countries, defaultValue: "gb", onChange });
    instance.part("select")!.on["change"]!(valueEvent("fr"));
    expect(instance.get().value).toBe("fr");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("fr");
    // The rendered value follows, so the control and the state agree.
    expect(instance.part("select")!.attrs.value).toBe("fr");
  });

  it("reports a controlled change without owning the value", () => {
    const onChange = vi.fn();
    const instance = nativeSelectPrimitive({ options: countries, value: "gb", onChange });
    instance.part("select")!.on["change"]!(valueEvent("fr"));
    expect(onChange).toHaveBeenCalledWith("fr");
    expect(instance.get().value).toBe("gb");
    instance.update({ value: "fr" });
    expect(instance.get().value).toBe("fr");
  });

  it("folds the onValueChange alias and calls it once", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const instance = nativeSelectPrimitive({ options: countries, onChange, onValueChange });
    instance.part("select")!.on["change"]!(valueEvent("fr"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();

    const aliasOnly = vi.fn();
    const aliased = nativeSelectPrimitive({ options: countries, onValueChange: aliasOnly });
    aliased.part("select")!.on["change"]!(valueEvent("gb"));
    expect(aliasOnly).toHaveBeenCalledWith("gb");
  });

  it("follows disabled, invalid, size and a changed id", () => {
    const instance = nativeSelectPrimitive({
      idSeed: "R1",
      label: "Country",
      disabled: true,
      invalid: true,
      size: "sm",
    });
    let select = instance.part("select")!;
    expect(select.attrs.disabled).toBe(true);
    expect(select.attrs["aria-invalid"]).toBe("true");
    expect(select.attrs["data-size"]).toBe("sm");
    expect(instance.part("root")!.attrs["data-disabled"]).toBe("");

    instance.update({ disabled: false, invalid: false, size: "default", id: "country" });
    select = instance.part("select")!;
    expect(select.attrs.disabled).toBeUndefined();
    expect(select.attrs["aria-invalid"]).toBeUndefined();
    expect(select.attrs.id).toBe("country");
    expect(instance.part("label")!.attrs["for"]).toBe("country");
  });

  it("offers a prompt only when asked and no option holds the empty value", () => {
    expect(nativeSelectPrompt({ placeholder: "Choose", options: countries })).toBe("Choose");
    expect(nativeSelectPrompt({ placeholder: "", options: countries })).toBeUndefined();
    expect(
      nativeSelectPrompt({ placeholder: "Choose", options: [{ value: "", label: "Any" }] }),
    ).toBeUndefined();
  });
});

describe("time-input primitive", () => {
  it("writes the fields from defaultValue and publishes both shapes", () => {
    const instance = timeInputPrimitive({
      label: "Starts at",
      defaultValue: { hour: 9, minute: 30 },
    });
    const root = instance.part("root")!;
    expect(root.attrs.role).toBe("group");
    expect(root.attrs["aria-label"]).toBe("Starts at");
    expect(root.attrs["data-slot"]).toBe("time-input");
    expect(root.attrs["data-part"]).toBe("input");
    expect(root.attrs["data-state"]).toBe("filled");
    expect(root.attrs["data-step"]).toBe(1);

    const hour = instance.part("input-segment", 0)!;
    expect(hour.tag).toBe("input");
    expect(hour.attrs.value).toBe("9");
    expect(hour.attrs["aria-label"]).toBe("Hour");
    expect(hour.attrs["aria-valuemin"]).toBe(0);
    expect(hour.attrs["aria-valuemax"]).toBe(23);
    expect(hour.attrs["aria-valuenow"]).toBe(9);
    expect(hour.attrs.role).toBe("spinbutton");
    expect(hour.index).toBe(0);

    const minute = instance.part("input-segment", 1)!;
    expect(minute.attrs.value).toBe("30");
    expect(minute.attrs["aria-label"]).toBe("Minute");
    expect(minute.index).toBe(1);

    expect(instance.part("separator")!.attrs["data-separator"]).toBe("");
    // The single field only exists in the one-field shape.
    expect(instance.part("input")).toBeUndefined();
  });

  it("reports only when both fields parse, and keeps the typed text", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({ onChange });
    instance.part("input-segment", 0)!.on["input"]!(valueEvent("09"));
    expect(onChange).not.toHaveBeenCalled();
    expect(instance.get().hourText).toBe("09");
    instance.part("input-segment", 1)!.on["input"]!(valueEvent("05"));
    expect(onChange).toHaveBeenCalledWith({ hour: 9, minute: 5 });
    expect(instance.get().value).toEqual({ hour: 9, minute: 5 });
    // The half-typed "09" is still what the field shows.
    expect(instance.get().hourText).toBe("09");
    expect(instance.part("input-segment", 0)!.attrs.value).toBe("09");
  });

  it("clamps what cannot parse on blur and clears on an empty pair", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({ defaultValue: { hour: 9, minute: 30 }, onChange });
    instance.part("input-segment", 0)!.on["input"]!(valueEvent("99"));
    expect(instance.part("input-segment", 0)!.attrs["data-invalid"]).toBe("");
    instance.part("input-segment", 0)!.on["blur"]!(new Event("blur"));
    expect(onChange).toHaveBeenLastCalledWith({ hour: 23, minute: 30 });
    expect(instance.get().hourText).toBe("23");

    const emptied = timeInputPrimitive({ defaultValue: { hour: 9, minute: 30 }, onChange });
    emptied.part("input-segment", 0)!.on["input"]!(valueEvent(""));
    emptied.part("input-segment", 1)!.on["input"]!(valueEvent(""));
    emptied.part("input-segment", 0)!.on["blur"]!(new Event("blur"));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(emptied.part("root")!.attrs["data-state"]).toBe("empty");
  });

  it("steps the hour and minute, wrapping each field", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({ defaultValue: { hour: 23, minute: 59 }, onChange });
    const up = keydown("ArrowUp");
    instance.part("input-segment", 0)!.on["keydown"]!(up as unknown as Event);
    expect(up.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
    instance.part("input-segment", 1)!.on["keydown"]!(keydown("ArrowUp") as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 0 });
    instance.part("input-segment", 1)!.on["keydown"]!(keydown("ArrowDown") as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 59 });
  });

  it("honours the minute increment and a 12-hour clock", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({ minuteStep: 15, hour12: true, onChange });
    instance.part("input-segment", 1)!.on["keydown"]!(keydown("ArrowUp") as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 0, minute: 15 });
    expect(instance.get().minuteStep).toBe(15);
    // 1 is not a legal increment; the primitive falls back to one.
    expect(timeInputPrimitive({ minuteStep: 7 }).get().minuteStep).toBe(1);

    const twelve = timeInputPrimitive({
      hour12: true,
      defaultValue: { hour: 21, minute: 5 },
    });
    const hour = twelve.part("input-segment", 0)!;
    expect(hour.attrs.value).toBe("9");
    expect(hour.attrs["aria-valuemax"]).toBe(12);
    expect(hour.attrs["aria-valuenow"]).toBe(9);
    expect(hour.attrs["aria-valuetext"]).toBe("9 PM");
    expect(twelve.part("root")!.attrs["data-hour12"]).toBe("");
  });

  it("parses the single field on blur and steps it with the arrows", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({
      singleField: true,
      label: "Bedtime",
      defaultValue: { hour: 9, minute: 30 },
      onChange,
    });
    expect(instance.part("input-segment", 0)).toBeUndefined();
    const field = instance.part("input")!;
    expect(field.attrs.value).toBe("9:30");
    expect(field.attrs["aria-label"]).toBe("Bedtime");
    expect(instance.part("root")!.attrs.role).toBeUndefined();
    expect(instance.part("root")!.attrs["data-single"]).toBe("");

    field.on["input"]!(valueEvent("9:30 pm"));
    field.on["blur"]!(new Event("blur"));
    expect(onChange).toHaveBeenLastCalledWith({ hour: 21, minute: 30 });

    instance.part("input")!.on["keydown"]!(keydown("ArrowUp", true) as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith({ hour: 22, minute: 30 });
  });

  it("keeps a controlled value and follows a host update", () => {
    const onChange = vi.fn();
    const instance = timeInputPrimitive({ value: { hour: 9, minute: 30 }, onChange });
    instance.part("input-segment", 0)!.on["input"]!(valueEvent("10"));
    expect(onChange).toHaveBeenCalledWith({ hour: 10, minute: 30 });
    // The host did not accept it; the strict field goes back to the host's value.
    expect(instance.get().value).toEqual({ hour: 9, minute: 30 });

    instance.update({ value: { hour: 11, minute: 30 } });
    expect(instance.get().value).toEqual({ hour: 11, minute: 30 });
    expect(instance.part("input-segment", 0)!.attrs.value).toBe("11");
  });
});

describe("number-input primitive", () => {
  it("publishes the root, the group, the field and the two step buttons", () => {
    const instance = numberInputPrimitive({ defaultValue: 3, min: 1, max: 8, label: "Seats" });
    const root = instance.part("root")!;
    expect(root.attrs["data-slot"]).toBe("number-input");
    expect(root.attrs["data-state"]).toBe("filled");
    expect(root.attrs["data-value"]).toBe(3);
    expect(instance.part("group")!.attrs["data-part"]).toBe("group");

    const control = instance.part("control")!;
    expect(control.tag).toBe("input");
    expect(control.attrs.value).toBe("3");
    expect(control.attrs.role).toBe("spinbutton");
    expect(control.attrs["aria-valuemin"]).toBe(1);
    expect(control.attrs["aria-valuemax"]).toBe(8);
    expect(control.attrs["aria-valuenow"]).toBe(3);
    expect(control.attrs["aria-label"]).toBe("Seats");
    expect(control.attrs.inputmode).toBe("decimal");
    expect(control.attrs["data-slot"]).toBe("number-input-control");

    const decrement = instance.part("decrement")!;
    const increment = instance.part("increment")!;
    expect(decrement.attrs["aria-label"]).toBe("Decrease");
    expect(decrement.attrs["data-step"]).toBe("down");
    expect(increment.attrs["aria-label"]).toBe("Increase");
    expect(increment.attrs["data-step"]).toBe("up");
    expect(decrement.attrs.disabled).toBeUndefined();
    expect(increment.attrs.disabled).toBeUndefined();
    // No name, no carrier.
    expect(instance.part("input")).toBeUndefined();
  });

  it("steps from a programmatic click and ignores a pointer press", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 3, onChange });
    instance.part("increment")!.on["click"]!(click(0));
    expect(onChange).toHaveBeenCalledWith(4);
    expect(instance.get().value).toBe(4);
    // detail 1 is a pointer press; the repeat already stepped.
    instance.part("increment")!.on["click"]!(click(1));
    expect(onChange).toHaveBeenCalledTimes(1);
    instance.part("decrement")!.on["click"]!(click(0));
    expect(onChange).toHaveBeenLastCalledWith(3);
  });

  it("commits the draft on blur and Enter, clamping to the bounds", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 3, min: 1, max: 8, onChange });
    const control = instance.part("control")!;
    control.on["focus"]!(new Event("focus"));
    expect(instance.get().draft).toBe("3");
    control.on["input"]!(valueEvent("99"));
    expect(instance.get().draft).toBe("99");
    control.on["blur"]!(new Event("blur"));
    expect(onChange).toHaveBeenLastCalledWith(8);
    expect(instance.get().value).toBe(8);
    expect(instance.part("control")!.attrs.value).toBe("8");

    instance.part("control")!.on["input"]!(valueEvent("5"));
    instance.part("control")!.on["keydown"]!(keydown("Enter") as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith(5);
  });

  it("steps with the arrow, page and edge keys", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 3, min: 1, max: 8, onChange });
    const control = instance.part("control")!;
    const arrow = keydown("ArrowUp");
    control.on["keydown"]!(arrow as unknown as Event);
    expect(arrow.defaultPrevented).toBe(true);
    expect(instance.get().value).toBe(4);
    control.on["keydown"]!(keydown("PageUp") as unknown as Event);
    expect(instance.get().value).toBe(8);
    control.on["keydown"]!(keydown("Home") as unknown as Event);
    expect(instance.get().value).toBe(1);
    control.on["keydown"]!(keydown("End") as unknown as Event);
    expect(instance.get().value).toBe(8);
    const tab = keydown("Tab");
    control.on["keydown"]!(tab as unknown as Event);
    expect(tab.defaultPrevented).toBe(false);
    // Shift is the ten-step stride.
    control.on["keydown"]!(keydown("ArrowUp", true) as unknown as Event);
    expect(instance.get().value).toBe(8);
  });

  it("uses a host format and parse at the commit points", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({
      defaultValue: 2.5,
      step: 0.5,
      format: (value) => value.toFixed(1) + " kg",
      parse: (text) => Number(text.replace(" kg", "")),
      onChange,
    });
    expect(instance.part("control")!.attrs.value).toBe("2.5 kg");
    instance.part("control")!.on["input"]!(valueEvent("3.5 kg"));
    instance.part("control")!.on["blur"]!(new Event("blur"));
    expect(onChange).toHaveBeenLastCalledWith(3.5);
    expect(instance.part("control")!.attrs.value).toBe("3.5 kg");
  });

  it("exposes the agent contract's text and restore", () => {
    const onChange = vi.fn();
    const instance = numberInputPrimitive({ defaultValue: 3, min: 1, max: 8, onChange });
    expect(instance.api.text()).toBe("3");
    expect(instance.api.restore("7")).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(7);
    expect(instance.api.text()).toBe("7");
    expect(instance.api.restore("nope")).toBe(false);
    instance.update({ readOnly: true });
    expect(instance.api.restore("2")).toBe(false);
  });

  it("renders the hidden form carrier only when named", () => {
    const instance = numberInputPrimitive({ defaultValue: 3, name: "seats" });
    const carrier = instance.part("input")!;
    expect(carrier.tag).toBe("input");
    expect(carrier.attrs.type).toBe("hidden");
    expect(carrier.attrs.name).toBe("seats");
    expect(carrier.attrs.value).toBe("3");
    expect(carrier.attrs["data-part"]).toBe("input");
    expect(carrier.attrs["data-slot"]).toBe("number-input-hidden-input");
    expect(carrier.attrs["aria-hidden"]).toBe("true");
    expect(carrier.attrs.tabindex).toBe(-1);
    expect(numberInputPrimitive({}).part("input")).toBeUndefined();
  });

  it("keeps a controlled value and reports through the alias", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const instance = numberInputPrimitive({ value: 3, onChange, onValueChange });
    instance.part("increment")!.on["click"]!(click(0));
    expect(onChange).toHaveBeenCalledWith(4);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(instance.get().value).toBe(3);
    instance.update({ value: 4 });
    expect(instance.get().value).toBe(4);

    const aliasOnly = vi.fn();
    const aliased = numberInputPrimitive({ defaultValue: 1, onValueChange: aliasOnly });
    aliased.part("increment")!.on["click"]!(click(0));
    expect(aliasOnly).toHaveBeenCalledWith(2);
  });

  it("refuses gestures while disabled or readOnly", () => {
    const instance = numberInputPrimitive({ defaultValue: 3, readOnly: true });
    instance.part("increment")!.on["click"]!(click(0));
    instance.part("control")!.on["keydown"]!(keydown("ArrowUp") as unknown as Event);
    instance.api.setValue(9);
    expect(instance.get().value).toBe(3);
    expect(instance.part("control")!.attrs.readonly).toBe(true);
    expect(instance.part("control")!.attrs["aria-readonly"]).toBe("true");
  });
});

describe("otp-input primitive", () => {
  it("publishes the group, the cells and one tab stop", () => {
    const instance = otpInputPrimitive({ label: "Code" });
    const root = instance.part("root")!;
    expect(root.attrs.role).toBe("group");
    expect(root.attrs["data-slot"]).toBe("otp-input");
    expect(root.attrs["aria-label"]).toBe("Code");
    expect(root.attrs["data-length"]).toBe(6);
    expect(root.attrs["data-state"]).toBe("incomplete");

    const first = instance.part("cell", 0)!;
    expect(first.tag).toBe("input");
    expect(first.attrs["aria-label"]).toBe("Digit 1 of 6");
    expect(first.attrs.maxlength).toBe(1);
    expect(first.attrs.inputmode).toBe("numeric");
    expect(first.attrs.autocomplete).toBe("one-time-code");
    expect(first.attrs.tabindex).toBe(0);
    expect(first.attrs["data-index"]).toBe(0);
    expect(instance.part("cell", 1)!.attrs.tabindex).toBe(-1);
    expect(instance.part("cell", 1)!.attrs.autocomplete).toBe("off");
    expect(instance.part("cell", 6)).toBeUndefined();
  });

  it("applies a digit, reports the code and asks for the next cell", () => {
    const onChange = vi.fn();
    const instance = otpInputPrimitive({ onChange });
    instance.part("cell", 0)!.on["input"]!(valueEvent("1"));
    expect(onChange).toHaveBeenCalledWith("1");
    expect(instance.get().cells[0]).toBe("1");
    expect(instance.get().focusIndex).toBe(1);
    expect(instance.get().focusRequest).toBe(1);
    expect(instance.part("cell", 1)!.attrs.tabindex).toBe(0);
    expect(instance.part("cell", 0)!.attrs["data-filled"]).toBe("");
  });

  it("distributes a paste and reports completion once", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const instance = otpInputPrimitive({ onChange, onComplete });
    const clipboard = { getData: (type: string) => (type === "text" ? "123456" : "") };
    instance.part("cell", 0)!.on["paste"]!({
      preventDefault() {},
      clipboardData: clipboard,
    } as unknown as Event);
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(instance.get().cells.join("")).toBe("123456");
    expect(instance.part("root")!.attrs["data-state"]).toBe("complete");
    expect(instance.part("root")!.attrs["data-filled-count"]).toBe(6);

    // The same complete code again is not a second completion.
    instance.part("cell", 5)!.on["input"]!(valueEvent("6"));
    expect(onComplete).toHaveBeenCalledTimes(1);
    // Breaking it resets the memory, so a new complete code reports again.
    instance.part("cell", 0)!.on["keydown"]!(keydown("Backspace") as unknown as Event);
    expect(instance.part("root")!.attrs["data-state"]).toBe("incomplete");
  });

  it("refuses characters a numeric code does not accept", () => {
    const onChange = vi.fn();
    const instance = otpInputPrimitive({ onChange });
    const rejected = keydown("a");
    instance.part("cell", 0)!.on["keydown"]!(rejected as unknown as Event);
    expect(rejected.defaultPrevented).toBe(true);
    instance.part("cell", 0)!.on["input"]!(valueEvent("a"));
    expect(onChange).not.toHaveBeenCalled();

    const letters = otpInputPrimitive({ type: "alphanumeric" });
    letters.part("cell", 0)!.on["input"]!(valueEvent("a"));
    expect(letters.get().cells[0]).toBe("a");
    expect(letters.part("cell", 0)!.attrs.inputmode).toBe("text");
  });

  it("walks back with Backspace through an empty cell", () => {
    const onChange = vi.fn();
    const instance = otpInputPrimitive({ onChange });
    instance.part("cell", 0)!.on["input"]!(valueEvent("1"));
    expect(instance.get().focusIndex).toBe(1);
    const event = keydown("Backspace");
    instance.part("cell", 1)!.on["keydown"]!(event as unknown as Event);
    expect(event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(instance.get().cells[0]).toBe("");
    expect(instance.get().focusIndex).toBe(0);
  });

  it("moves with the arrows and Home/End", () => {
    const instance = otpInputPrimitive({});
    instance.part("cell", 0)!.on["keydown"]!(keydown("ArrowRight") as unknown as Event);
    expect(instance.get().focusIndex).toBe(1);
    instance.part("cell", 1)!.on["keydown"]!(keydown("End") as unknown as Event);
    expect(instance.get().focusIndex).toBe(5);
    instance.part("cell", 5)!.on["keydown"]!(keydown("ArrowRight") as unknown as Event);
    expect(instance.get().focusIndex).toBe(5);
    instance.part("cell", 5)!.on["keydown"]!(keydown("Home") as unknown as Event);
    expect(instance.get().focusIndex).toBe(0);
  });

  it("groups the cells and publishes the separator between runs", () => {
    const instance = otpInputPrimitive({ length: 6, groupSize: 3 });
    expect(instance.get().groups).toBe(2);
    expect(instance.part("group", 0)!.attrs["data-slot"]).toBe("otp-input-group");
    expect(instance.part("group", 1)!.attrs["data-part"]).toBe("group");
    expect(instance.part("group", 2)).toBeUndefined();
    expect(instance.part("separator", 0)).toBeUndefined();
    const separator = instance.part("separator", 1)!;
    expect(separator.tag).toBe("span");
    expect(separator.attrs["data-slot"]).toBe("otp-input-separator");
    expect(separator.attrs["aria-hidden"]).toBe("true");
    expect(instance.part("separator", 2)).toBeUndefined();
    // An ungrouped code has no runs and no dash.
    expect(otpInputPrimitive({}).part("group", 0)).toBeUndefined();
  });

  it("carries the code into a named form field", () => {
    const instance = otpInputPrimitive({ name: "code", value: "123" });
    const carrier = instance.part("input")!;
    expect(carrier.attrs.type).toBe("hidden");
    expect(carrier.attrs.name).toBe("code");
    expect(carrier.attrs.value).toBe("123");
    expect(carrier.attrs["data-part"]).toBe("input");
    expect(carrier.attrs["data-slot"]).toBe("otp-input-input");
    expect(otpInputPrimitive({}).part("input")).toBeUndefined();
  });

  it("keeps a controlled code the host did not accept", () => {
    const onChange = vi.fn();
    const instance = otpInputPrimitive({ value: "", onChange });
    instance.part("cell", 0)!.on["input"]!(valueEvent("1"));
    expect(onChange).toHaveBeenCalledWith("1");
    expect(instance.get().cells[0]).toBe("");
    instance.update({ value: "42" });
    expect(instance.get().cells[0]).toBe("4");
    expect(instance.get().cells[1]).toBe("2");
  });

  it("clamps the length, re-cuts the cells and keeps the tab stop in range", () => {
    const instance = otpInputPrimitive({ value: "123456", length: 4 });
    expect(instance.get().length).toBe(4);
    expect(instance.get().cells).toEqual(["1", "2", "3", "4"]);
    expect(otpInputPrimitive({ length: 999 }).get().length).toBe(32);
    expect(otpInputPrimitive({ length: Number.NaN }).get().length).toBe(6);
    expect(otpInputPrimitive({ length: -3 }).get().length).toBe(0);
  });

  it("clears through the api, asks for the first cell and respects readOnly", () => {
    const instance = otpInputPrimitive({});
    instance.api.setValue("123");
    const before = instance.get().focusRequest;
    instance.api.clear();
    expect(instance.get().cells.join("")).toBe("");
    expect(instance.get().focusIndex).toBe(0);
    expect(instance.get().focusRequest).toBe(before + 1);

    instance.update({ readOnly: true });
    instance.api.setValue("999");
    expect(instance.get().cells.join("")).toBe("");
    expect(instance.part("cell", 0)!.attrs.readonly).toBe(true);
    expect(instance.part("cell", 0)!.attrs["aria-readonly"]).toBe("true");
  });

  it("writes the cell ids from the host's prefix", () => {
    const instance = otpInputPrimitive({ id: "otp", length: 2 });
    expect(instance.part("cell", 0)!.attrs.id).toBe("otp-cell-0");
    expect(instance.part("cell", 1)!.attrs.id).toBe("otp-cell-1");
    expect(otpInputPrimitive({ length: 1 }).part("cell", 0)!.attrs.id).toBeUndefined();
  });
});
