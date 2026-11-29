// The checkbox primitive: two shapes, the indeterminate bookkeeping and the
// folded callback name — kernel-level, with no element created by core.

import { describe, expect, it, vi } from "vite-plus/test";
import { checkboxPrimitive, checkboxStateName } from "../src/primitives/checkbox";
import type { PrimitiveInstance } from "../src/primitive";
import type {
  PrimitiveCheckboxApi,
  PrimitiveCheckboxOptions,
  PrimitiveCheckboxState,
} from "../src/primitives/checkbox";

type CheckboxInstance = PrimitiveInstance<
  PrimitiveCheckboxOptions,
  PrimitiveCheckboxState,
  PrimitiveCheckboxApi
>;

const partOf = (instance: CheckboxInstance, name: string) => {
  const part = instance.part(name);
  if (part === undefined) {
    throw new Error(`no ${name} part`);
  }
  return part;
};

describe("checkbox primitive (native shape)", () => {
  it("renders the box, the input and the mark", () => {
    const instance = checkboxPrimitive({ label: "Accept" });
    const box = partOf(instance, "root");
    expect(box.tag).toBe("span");
    expect(box.attrs["data-slot"]).toBe("checkbox");
    expect(box.attrs["data-state"]).toBe("unchecked");
    expect(instance.part("control")).toBeUndefined();

    const input = partOf(instance, "input");
    expect(input.tag).toBe("input");
    expect(input.attrs["type"]).toBe("checkbox");
    expect(input.attrs["data-slot"]).toBe("checkbox-input");
    expect(input.attrs["checked"]).toBeUndefined();
    expect(input.attrs["name"]).toBeUndefined();
    expect(Object.keys(input.on)).toEqual(["change"]);

    const mark = partOf(instance, "indicator");
    expect(mark.attrs["aria-hidden"]).toBe("true");
    expect(mark.attrs["data-part"]).toBe("indicator");
    expect(mark.attrs["data-slot"]).toBe("checkbox-indicator");
  });

  it("renders the label row when label is given at creation", () => {
    const instance = checkboxPrimitive({ label: "Accept" });
    const row = partOf(instance, "label");
    expect(row.tag).toBe("label");
    expect(row.attrs["data-slot"]).toBe("label");
    expect(partOf(instance, "label-text").state).toEqual({ label: "Accept" });
    expect(instance.get().labelled).toBe(true);
  });

  it("keeps the shape it was created with", () => {
    const instance = checkboxPrimitive({ label: "Accept" });
    instance.update({ label: "" });
    expect(instance.part("label")).toBeDefined();
    expect(instance.get().labelled).toBe(true);
  });

  it("toggles from the native change listener", () => {
    const onChange = vi.fn();
    const instance = checkboxPrimitive({ onChange });
    partOf(instance, "input").on["change"]?.(new Event("change"));
    expect(instance.get().checked).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(partOf(instance, "root").attrs["data-state"]).toBe("checked");
  });

  it("refuses the change while read-only", () => {
    const onChange = vi.fn();
    const instance = checkboxPrimitive({ readOnly: true, onChange });
    partOf(instance, "input").on["change"]?.(new Event("change"));
    expect(instance.get().checked).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("carries the form attributes", () => {
    const instance = checkboxPrimitive({
      name: "terms",
      value: "accepted",
      form: "signup",
      required: true,
      checked: true,
      disabled: true,
    });
    const input = partOf(instance, "input").attrs;
    expect(input["name"]).toBe("terms");
    expect(input["value"]).toBe("accepted");
    expect(input["form"]).toBe("signup");
    expect(input["required"]).toBe(true);
    expect(input["checked"]).toBe(true);
    expect(input["disabled"]).toBe(true);
    expect(input["data-state"]).toBe("checked");
  });
});

describe("checkbox primitive (button shape)", () => {
  it("renders button[role=checkbox] and no native box", () => {
    const instance = checkboxPrimitive({ renderAsButton: true, name: "terms" });
    const control = partOf(instance, "control");
    expect(control.tag).toBe("button");
    expect(control.attrs["role"]).toBe("checkbox");
    expect(control.attrs["aria-checked"]).toBe("false");
    expect(control.attrs["data-state"]).toBe("unchecked");
    expect(control.attrs["name"]).toBe("terms");
    expect(control.attrs["tabindex"]).toBe(0);
    expect(instance.part("root")).toBeUndefined();
    expect(instance.part("input")).toBeUndefined();
  });

  it("reports mixed through aria-checked", () => {
    const instance = checkboxPrimitive({ renderAsButton: true, indeterminate: true });
    expect(partOf(instance, "control").attrs["aria-checked"]).toBe("mixed");
    expect(partOf(instance, "control").attrs["data-state"]).toBe("indeterminate");
    expect(partOf(instance, "control").attrs["data-indeterminate"]).toBe("");
  });

  it("toggles on click and on Space, and suppresses Enter", () => {
    const onChange = vi.fn();
    const instance = checkboxPrimitive({ renderAsButton: true, onChange });
    const control = partOf(instance, "control");
    control.on["click"]?.(new Event("click"));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(partOf(instance, "control").attrs["aria-checked"]).toBe("true");

    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    control.on["keydown"]?.(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(instance.get().checked).toBe(true);

    const space = new KeyboardEvent("keydown", { key: " ", cancelable: true });
    control.on["keydown"]?.(space);
    expect(space.defaultPrevented).toBe(true);
    expect(instance.get().checked).toBe(false);
  });
});

describe("checkbox primitive: mixed state", () => {
  it("a mixed box becomes checked, never unchecked", () => {
    const instance = checkboxPrimitive({ indeterminate: true });
    expect(checkboxStateName(instance.get())).toBe("indeterminate");
    instance.api.toggle();
    expect(instance.get().checked).toBe(true);
    expect(instance.get().indeterminate).toBe(false);
  });

  it("follows a changed prop but not a stale one after a local clear", () => {
    const instance = checkboxPrimitive({ indeterminate: true });
    instance.api.toggle();
    expect(instance.get().indeterminate).toBe(false);
    // The host resends the same prop: the local clear stands.
    instance.update({ indeterminate: true, disabled: false });
    expect(instance.get().indeterminate).toBe(false);
    // The host flips it: the prop is followed.
    instance.update({ indeterminate: false });
    instance.update({ indeterminate: true });
    expect(instance.get().indeterminate).toBe(true);
  });

  it("clears the mixed state from the native change path", () => {
    const instance = checkboxPrimitive({ indeterminate: true });
    partOf(instance, "input").on["change"]?.(new Event("change"));
    expect(instance.get()).toMatchObject({ checked: true, indeterminate: false });
  });
});

describe("checkbox primitive contract", () => {
  it("reports a controlled change without writing it", () => {
    const onChange = vi.fn();
    const instance = checkboxPrimitive({ checked: false, onChange });
    instance.api.toggle();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(instance.get().checked).toBe(false);
    instance.update({ checked: true });
    expect(instance.get().checked).toBe(true);
  });

  it("folds the older callback name onto onChange", () => {
    const onChange = vi.fn();
    const onCheckedChange = vi.fn();
    const both = checkboxPrimitive({ renderAsButton: true, onChange, onCheckedChange });
    both.emit("onCheckedChange", true);
    expect(onChange).toHaveBeenCalledTimes(1);

    const aliasOnly = checkboxPrimitive({ onCheckedChange });
    aliasOnly.api.toggle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("refuses a disabled box", () => {
    const onChange = vi.fn();
    const instance = checkboxPrimitive({ disabled: true, onChange });
    instance.api.toggle();
    expect(instance.get().checked).toBe(false);
    expect(partOf(instance, "input").attrs["disabled"]).toBe(true);
  });

  it("exposes the view component's imperative names", () => {
    const instance = checkboxPrimitive({});
    expect(instance.api.checked()).toBe(false);
    expect(instance.api.indeterminate()).toBe(false);
    instance.api.setChecked(true);
    expect(instance.api.getChecked()).toBe(true);
    expect(instance.api.getIndeterminate()).toBe(false);
  });

  it("names the visual state", () => {
    expect(checkboxStateName(checkboxPrimitive({}).get())).toBe("unchecked");
    expect(checkboxStateName(checkboxPrimitive({ checked: true }).get())).toBe("checked");
    expect(checkboxStateName(checkboxPrimitive({ indeterminate: true }).get())).toBe("indeterminate");
  });
});
