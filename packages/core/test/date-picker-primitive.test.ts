// The date picker's contract without a view: the open/close machine, the field
// commit-before-open rule, choosing a day or a preset, the visible month, the
// form carrier and the hint id.

import { describe, expect, it, vi } from "vite-plus/test";
import { datePickerPrimitive } from "../src/primitives/date-picker";

const date = (year: number, month: number, day: number) => ({ year, month, day });

const january = { today: date(2024, 1, 15) };

describe("date-picker primitive panel", () => {
  it("starts closed and publishes the field and trigger", () => {
    const picker = datePickerPrimitive({ ...january, label: "Start date" });
    expect(picker.api.isOpen()).toBe(false);
    expect(picker.part("panel")).toBeUndefined();
    expect(picker.part("root")?.attrs["data-state"]).toBe("closed");
    expect(picker.part("input")?.attrs["aria-haspopup"]).toBe("dialog");
    expect(picker.part("input")?.attrs["aria-expanded"]).toBe("false");
    expect(picker.part("input")?.attrs["aria-label"]).toBe("Start date");
    expect(picker.part("trigger")?.attrs["aria-label"]).toBe("Choose date, Start date");
    expect(picker.part("trigger")?.attrs["aria-expanded"]).toBe("false");
    picker.dispose();
  });

  it("renders the inline panel from defaultOpen", () => {
    const picker = datePickerPrimitive({ ...january, defaultOpen: true });
    const panel = picker.part("panel");
    expect(panel?.attrs["role"]).toBe("dialog");
    expect(panel?.attrs["aria-modal"]).toBe("false");
    expect(panel?.attrs["aria-label"]).toBe("Date calendar");
    expect(panel?.attrs["data-calendar-panel"]).toBe("");
    expect(picker.part("input")?.attrs["aria-expanded"]).toBe("true");
    expect(picker.part("root")?.attrs["data-state"]).toBe("open");
    expect(picker.part("calendar-host")?.attrs["data-calendar-host"]).toBe("");
    expect(picker.part("previous")?.attrs["aria-label"]).toBe("Previous month");
    expect(picker.part("next")?.attrs["aria-label"]).toBe("Next month");
    picker.dispose();
  });

  it("opens from the field with Enter, committing the text first", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, onChange, onOpenChange });
    picker.api.setText("2024-06-20");
    expect(picker.api.fieldKey("Enter")).toBe(true);
    expect(onChange).toHaveBeenCalledWith(date(2024, 6, 20));
    expect(picker.api.isOpen()).toBe(true);
    expect(picker.api.visibleMonth()).toEqual(date(2024, 6, 1));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(picker.api.openedFrom()).toBe("field");
    picker.dispose();
  });

  it("opens from Space without committing", () => {
    const onChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, onChange });
    picker.api.setText("2024-06-20");
    expect(picker.api.fieldKey(" ")).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(picker.api.isOpen()).toBe(true);
    picker.dispose();
  });

  it("toggles from the trigger and records where the open came from", () => {
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, onOpenChange });
    picker.part("trigger")?.on.click?.(new Event("click", { cancelable: true }));
    expect(picker.api.isOpen()).toBe(true);
    expect(picker.api.openedFrom()).toBe("button");
    picker.part("trigger")?.on.click?.(new Event("click", { cancelable: true }));
    expect(picker.api.isOpen()).toBe(false);
    expect(onOpenChange.mock.calls.map((call) => call[0])).toEqual([true, false]);
    picker.dispose();
  });

  it("closes on Escape from the grid and prevents the default", () => {
    const picker = datePickerPrimitive({ ...january, defaultOpen: true });
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    picker.part("root")?.on.keydown?.(event);
    expect(event.defaultPrevented).toBe(true);
    expect(picker.api.isOpen()).toBe(false);
    picker.dispose();

    const closed = datePickerPrimitive({ ...january });
    const again = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    closed.part("root")?.on.keydown?.(again);
    expect(again.defaultPrevented).toBe(false);
    closed.dispose();
  });

  it("moves the visible month with the navigation buttons", () => {
    const picker = datePickerPrimitive({ ...january, defaultOpen: true });
    picker.part("next")?.on.click?.(new Event("click", { cancelable: true }));
    expect(picker.api.visibleMonth()).toEqual(date(2024, 2, 1));
    picker.part("previous")?.on.click?.(new Event("click", { cancelable: true }));
    picker.part("previous")?.on.click?.(new Event("click", { cancelable: true }));
    expect(picker.api.visibleMonth()).toEqual(date(2023, 12, 1));
    picker.dispose();
  });
});

describe("date-picker primitive selection", () => {
  it("chooses a day, writes it, closes and reports it once", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, defaultOpen: true, onChange, onOpenChange });
    picker.api.choose(date(2024, 1, 20));
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(picker.api.value()).toEqual(date(2024, 1, 20));
    expect(picker.part("input")?.attrs["value"]).toBe("2024-01-20");
    expect(picker.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(picker.api.visibleMonth()).toEqual(date(2024, 1, 1));
    picker.dispose();
  });

  it("chooses a preset by position and refuses one outside the bounds", () => {
    const onChange = vi.fn();
    const presets = [
      { label: "Start of month", value: date(2024, 1, 1) },
      { label: "Later", value: date(2024, 6, 1) },
    ];
    const picker = datePickerPrimitive({
      ...january,
      defaultOpen: true,
      max: date(2024, 3, 31),
      presets,
      onChange,
    });
    expect(picker.part("preset", 0)?.attrs["aria-pressed"]).toBe("false");
    expect(picker.part("preset", 1)?.attrs["disabled"]).toBe(true);
    picker.part("preset", 1)?.on.click?.(new Event("click"));
    expect(onChange).not.toHaveBeenCalled();
    expect(picker.api.isOpen()).toBe(true);

    picker.part("preset", 0)?.on.click?.(new Event("click"));
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 1));
    expect(picker.api.isOpen()).toBe(false);
    picker.dispose();
  });

  it("clears the field", () => {
    const onChange = vi.fn();
    const picker = datePickerPrimitive({ defaultValue: date(2024, 1, 5), onChange });
    picker.api.clearDate();
    expect(onChange).toHaveBeenCalledWith(undefined);
    expect(picker.api.text()).toBe("");
    picker.dispose();
  });

  it("writes nothing in read-only mode but still refuses in disabled mode", () => {
    const readOnlyChange = vi.fn();
    const readOnly = datePickerPrimitive({
      defaultValue: date(2024, 1, 5),
      defaultOpen: true,
      readOnly: true,
      onChange: readOnlyChange,
    });
    readOnly.api.choose(date(2024, 1, 20));
    expect(readOnlyChange).not.toHaveBeenCalled();
    expect(readOnly.api.value()).toEqual(date(2024, 1, 5));
    // Read-only still closes, as the view-based component did.
    expect(readOnly.api.isOpen()).toBe(false);
    readOnly.dispose();

    const disabledChange = vi.fn();
    const disabled = datePickerPrimitive({ disabled: true, onChange: disabledChange });
    disabled.api.clearDate();
    expect(disabledChange).not.toHaveBeenCalled();
    disabled.dispose();
  });

  it("folds the older callback name onto onChange", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, onChange, onValueChange });
    picker.api.choose(date(2024, 1, 20));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();
    picker.dispose();
  });
});

describe("date-picker primitive controlled state", () => {
  it("follows a controlled open and keeps it when control is dropped", () => {
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, open: false, onOpenChange });
    expect(picker.api.isOpen()).toBe(false);

    picker.update({ open: true });
    expect(picker.api.isOpen()).toBe(true);
    expect(picker.part("panel")).not.toBeUndefined();

    picker.update({ open: undefined });
    expect(picker.api.isOpen()).toBe(true);

    picker.update({ open: false });
    expect(picker.api.isOpen()).toBe(false);
    expect(picker.part("panel")).toBeUndefined();
    picker.dispose();
  });

  it("reports a close request even when the host keeps it open", () => {
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ ...january, open: true, onOpenChange });
    expect(picker.api.isOpen()).toBe(true);
    picker.api.close();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(picker.api.isOpen()).toBe(true);
    picker.dispose();
  });

  it("vetoes an open while disabled, and opens when the veto lifts", () => {
    const picker = datePickerPrimitive({ ...january, open: true, disabled: true });
    expect(picker.api.isOpen()).toBe(false);
    expect(picker.part("panel")).toBeUndefined();

    picker.update({ open: true, disabled: false });
    expect(picker.api.isOpen()).toBe(true);
    expect(picker.part("panel")).not.toBeUndefined();
    picker.dispose();
  });

  it("does not open from the field while disabled", () => {
    const onOpenChange = vi.fn();
    const picker = datePickerPrimitive({ disabled: true, onOpenChange });
    expect(picker.api.fieldKey("Enter")).toBe(true);
    expect(picker.api.isOpen()).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    picker.dispose();
  });

  it("follows a controlled value without discarding typed text", () => {
    const picker = datePickerPrimitive({ value: date(2024, 1, 1) });
    expect(picker.api.text()).toBe("2024-01-01");
    picker.api.setText("2024-01-0");
    picker.update({ label: "Other" });
    expect(picker.api.text()).toBe("2024-01-0");
    picker.update({ value: date(2024, 2, 2) });
    expect(picker.api.text()).toBe("2024-02-02");
    expect(picker.api.value()).toEqual(date(2024, 2, 2));
    picker.dispose();
  });
});

describe("date-picker primitive form and hint", () => {
  it("renders the hidden ISO carrier only when named", () => {
    const unnamed = datePickerPrimitive({ ...january });
    expect(unnamed.part("carrier")).toBeUndefined();
    unnamed.dispose();

    const named = datePickerPrimitive({
      defaultValue: date(2024, 1, 5),
      name: "start",
      required: true,
    });
    const carrier = named.part("carrier");
    expect(carrier?.tag).toBe("input");
    expect(carrier?.attrs["type"]).toBe("hidden");
    expect(carrier?.attrs["name"]).toBe("start");
    expect(carrier?.attrs["value"]).toBe("2024-01-05");
    expect(carrier?.attrs["required"]).toBe(true);
    expect(carrier?.attrs["data-slot"]).toBe("date-picker-input");
    named.dispose();
  });

  it("carries an empty value rather than omitting the field when nothing is chosen", () => {
    const picker = datePickerPrimitive({ name: "start" });
    expect(picker.part("carrier")?.attrs["value"]).toBe("");
    picker.dispose();
  });

  it("publishes the hint with the id the field describes itself by", () => {
    const picker = datePickerPrimitive({ ...january, hint: "YYYY-MM-DD", idSeed: "r7" });
    const hint = picker.part("hint");
    expect(hint?.tag).toBe("span");
    expect(hint?.attrs["id"]).toBe("r7-hint");
    expect(hint?.attrs["data-part"]).toBe("hint");
    expect(picker.part("input")?.attrs["aria-describedby"]).toBe("r7-hint");

    const withoutHint = datePickerPrimitive({ ...january });
    expect(withoutHint.part("hint")).toBeUndefined();
    expect(withoutHint.part("input")?.attrs["aria-describedby"]).toBeUndefined();
    withoutHint.dispose();
  });

  it("renders the clear button only when clearable", () => {
    const plain = datePickerPrimitive({ ...january });
    expect(plain.part("clear")).toBeUndefined();
    plain.dispose();

    const clearable = datePickerPrimitive({ defaultValue: date(2024, 1, 5), clearable: true });
    expect(clearable.part("clear")?.attrs["aria-label"]).toBe("Clear date");
    expect(clearable.part("clear")?.attrs["data-part"]).toBe("clear");
    clearable.dispose();
  });

  it("passes the bounds and the host predicate to the panel calendar", () => {
    const picker = datePickerPrimitive({
      ...january,
      min: date(2024, 1, 10),
      max: date(2024, 1, 20),
      isDateDisabled: (day) => day.day === 12,
    });
    expect(picker.api.calendarDisabled(date(2024, 1, 5))).toBe(true);
    expect(picker.api.calendarDisabled(date(2024, 1, 12))).toBe(true);
    expect(picker.api.calendarDisabled(date(2024, 1, 15))).toBe(false);
    expect(picker.api.calendarLabel()).toBe("Date calendar");
    picker.dispose();
  });
});
