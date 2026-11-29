// The date field's contract without a view: the raw-text/commit split, the range
// rule, the arrow stepping, the derived picker name and the alias fold.

import { describe, expect, it, vi } from "vite-plus/test";
import { dateInputPrimitive } from "../src/primitives/date-input";

const date = (year: number, month: number, day: number) => ({ year, month, day });

describe("date-input primitive parts", () => {
  it("publishes the field row, the text input and the picker affordance", () => {
    const input = dateInputPrimitive({ label: "Start date" });
    const root = input.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-slot"]).toBe("date-input");
    expect(root?.attrs["data-part"]).toBe("input");
    expect(root?.attrs["data-state"]).toBe("empty");
    expect(root?.attrs["data-pickable"]).toBe("");

    const field = input.part("input");
    expect(field?.tag).toBe("input");
    expect(field?.attrs["type"]).toBe("text");
    expect(field?.attrs["inputmode"]).toBe("numeric");
    expect(field?.attrs["autocomplete"]).toBe("off");
    expect(field?.attrs["value"]).toBe("");
    expect(field?.attrs["aria-label"]).toBe("Start date");
    expect(field?.attrs["aria-invalid"]).toBeUndefined();

    input.dispose();
  });

  it("shows the default value as ISO and marks the field filled", () => {
    const input = dateInputPrimitive({ defaultValue: date(2024, 3, 5) });
    expect(input.part("input")?.attrs["value"]).toBe("2024-03-05");
    expect(input.part("root")?.attrs["data-state"]).toBe("filled");
    expect(input.api.value()).toEqual(date(2024, 3, 5));
    input.dispose();
  });

  it("names the picker button from the field label, or generically", () => {
    const named = dateInputPrimitive({ label: "Start date" });
    expect(named.part("picker")?.attrs["aria-label"]).toBe("Choose date, Start date");
    named.dispose();

    const generic = dateInputPrimitive({ label: "" });
    expect(generic.part("picker")?.attrs["aria-label"]).toBe("Choose date");
    generic.dispose();

    const overridden = dateInputPrimitive({ label: "Start", pickerLabel: "Open" });
    expect(overridden.part("picker")?.attrs["aria-label"]).toBe("Open");
    overridden.dispose();
  });

  it("omits the picker affordance when it is not pickable", () => {
    const input = dateInputPrimitive({ pickable: false });
    expect(input.part("picker")).toBeUndefined();
    expect(input.part("picker-icon")).toBeUndefined();
    expect(input.part("root")?.attrs["data-pickable"]).toBeUndefined();
    input.dispose();
  });

  it("reports the picker request and prevents the button's default", () => {
    const onOpenPicker = vi.fn();
    const input = dateInputPrimitive({ onOpenPicker });
    const event = new Event("click", { cancelable: true });
    input.part("picker")?.on.click?.(event);
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(input.api.value()).toBeUndefined();
    input.dispose();
  });
});

describe("date-input primitive parsing", () => {
  it("keeps raw text until a commit, then normalises it", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ onChange });
    input.api.setText("3/5/2024");
    expect(input.api.text()).toBe("3/5/2024");
    expect(input.part("root")?.attrs["data-state"]).toBe("filled");
    expect(onChange).not.toHaveBeenCalled();

    input.api.commit();
    expect(onChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(input.api.text()).toBe("2024-03-05");
    expect(input.api.value()).toEqual(date(2024, 3, 5));
    input.dispose();
  });

  it("reads the numeric order from the locale", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ onChange, locale: "en-GB" });
    input.api.setText("05/03/2024");
    input.api.commit();
    expect(onChange).toHaveBeenCalledWith(date(2024, 3, 5));
    input.dispose();
  });

  it("reports unparseable text and keeps it visible and invalid", () => {
    const onInvalid = vi.fn();
    const onChange = vi.fn();
    const input = dateInputPrimitive({ onInvalid, onChange });
    input.api.setText("not a date");
    input.api.commit();
    expect(onInvalid).toHaveBeenCalledWith("not a date");
    expect(onChange).not.toHaveBeenCalled();
    expect(input.api.text()).toBe("not a date");
    expect(input.part("input")?.attrs["aria-invalid"]).toBe("true");
    expect(input.part("root")?.attrs["data-invalid"]).toBe("");
    input.dispose();
  });

  it("refuses a parsed date outside min and max", () => {
    const onInvalid = vi.fn();
    const onChange = vi.fn();
    const input = dateInputPrimitive({
      onInvalid,
      onChange,
      min: date(2024, 3, 10),
      max: date(2024, 3, 20),
    });
    input.api.setText("2024-03-05");
    input.api.commit();
    expect(onInvalid).toHaveBeenCalledWith("2024-03-05");
    expect(onChange).not.toHaveBeenCalled();
    input.dispose();
  });

  it("clears the value when the field is committed empty", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ defaultValue: date(2024, 3, 5), onChange });
    input.api.setText("");
    input.api.commit();
    expect(onChange).toHaveBeenCalledWith(undefined);
    expect(input.api.value()).toBeUndefined();
    expect(input.part("root")?.attrs["data-state"]).toBe("empty");
    input.dispose();
  });

  it("folds the older callback name onto onChange, once per commit", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const input = dateInputPrimitive({ onChange, onValueChange });
    input.api.setText("2024-03-05");
    input.api.commit();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();
    input.dispose();

    const aliasOnly = dateInputPrimitive({ onValueChange });
    aliasOnly.api.setText("2024-03-05");
    aliasOnly.api.commit();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    aliasOnly.dispose();
  });

  it("keeps typed text when an unrelated prop changes", () => {
    const input = dateInputPrimitive({ defaultValue: date(2024, 3, 5) });
    input.api.setText("2024-03-0");
    input.update({ label: "Other" });
    expect(input.api.text()).toBe("2024-03-0");
    input.update({ value: date(2024, 4, 4) });
    expect(input.api.text()).toBe("2024-04-04");
    input.dispose();
  });
});

describe("date-input primitive stepping", () => {
  it("steps a day, or a week with weeks=true", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ defaultValue: date(2024, 3, 10), onChange });
    input.api.step(1, false);
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 11));
    input.api.step(-1, false);
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 10));
    input.api.step(1, true);
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 17));
    input.dispose();
  });

  it("starts from today when there is no value", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ today: date(2024, 5, 20), onChange });
    input.api.step(1, false);
    expect(onChange).toHaveBeenCalledWith(date(2024, 5, 21));
    input.dispose();
  });

  it("clamps at min and max instead of leaving the range", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({
      defaultValue: date(2024, 3, 20),
      max: date(2024, 3, 20),
      onChange,
    });
    input.api.step(1, false);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.api.value()).toEqual(date(2024, 3, 20));
    input.dispose();
  });

  it("ignores the arrows and the commit while disabled or read-only", () => {
    for (const flag of ["disabled", "readOnly"] as const) {
      const onChange = vi.fn();
      const onInvalid = vi.fn();
      const input = dateInputPrimitive({ defaultValue: date(2024, 3, 10), onChange, onInvalid, [flag]: true });
      input.api.step(1, false);
      input.api.setText("nonsense");
      input.api.commit();
      expect(onChange).not.toHaveBeenCalled();
      expect(onInvalid).not.toHaveBeenCalled();
      input.dispose();
    }
  });

  it("mirrors disabled and readOnly into the field", () => {
    const disabled = dateInputPrimitive({ disabled: true });
    expect(disabled.part("input")?.attrs["disabled"]).toBe(true);
    expect(disabled.part("root")?.attrs["data-disabled"]).toBe("");
    disabled.dispose();

    const readOnly = dateInputPrimitive({ readOnly: true });
    expect(readOnly.part("input")?.attrs["readonly"]).toBe(true);
    expect(readOnly.part("root")?.attrs["data-readonly"]).toBe("");
    readOnly.dispose();
  });

  it("wires the input listeners to the same rules", () => {
    const onChange = vi.fn();
    const input = dateInputPrimitive({ onChange });
    const field = input.part("input");
    const target = { value: "2024-06-01" };
    field?.on.input?.({ target } as unknown as Event);
    expect(input.api.text()).toBe("2024-06-01");
    field?.on.blur?.(new Event("blur"));
    expect(onChange).toHaveBeenCalledWith(date(2024, 6, 1));
    input.dispose();
  });
});
