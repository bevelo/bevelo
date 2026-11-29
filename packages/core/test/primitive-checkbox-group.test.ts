// The checkbox-group primitive: the set, the tab stop and the movement model,
// with no element and no roving engine involved.

import { describe, expect, it, vi } from "vite-plus/test";
import { checkboxGroupPrimitive } from "../src/primitives/checkbox-group";
import type { PrimitiveInstance } from "../src/primitive";
import type {
  PrimitiveCheckboxGroupApi,
  PrimitiveCheckboxGroupItem,
  PrimitiveCheckboxGroupOptions,
  PrimitiveCheckboxGroupState,
} from "../src/primitives/checkbox-group";

type GroupInstance = PrimitiveInstance<
  PrimitiveCheckboxGroupOptions,
  PrimitiveCheckboxGroupState,
  PrimitiveCheckboxGroupApi
>;

const ITEMS: PrimitiveCheckboxGroupItem[] = [
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS", description: "Text message" },
  { id: "push", label: "Push" },
];

const partOf = (instance: GroupInstance, name: string, index: number) => {
  const part = instance.part(name, { index });
  if (part === undefined) {
    throw new Error(`no ${name} part at ${index}`);
  }
  return part;
};

describe("checkbox-group primitive", () => {
  it("renders the group and one row per item", () => {
    const instance = checkboxGroupPrimitive({ label: "Notifications", items: ITEMS });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("group");
    expect(root?.attrs["data-slot"]).toBe("checkbox-group");
    expect(root?.attrs["data-part"]).toBe("group");
    expect(root?.attrs["aria-label"]).toBe("Notifications");
    expect(root?.attrs["data-count"]).toBe("3");
    expect(root?.attrs["data-orientation"]).toBe("vertical");

    expect(partOf(instance, "item", 1).tag).toBe("div");
    expect(partOf(instance, "item", 1).attrs["data-state"]).toBe("unchecked");
    expect(partOf(instance, "label", 1).state).toEqual({ label: "SMS" });
    expect(partOf(instance, "description", 1).state).toEqual({ description: "Text message" });
    expect(instance.part("description", 0)).toBeUndefined();
    expect(partOf(instance, "checkbox", 0).attrs["aria-label"]).toBe("Email");
    expect(partOf(instance, "indicator", 0).attrs["data-part"]).toBe("indicator");
  });

  it("omits a part whose index names no item", () => {
    const instance = checkboxGroupPrimitive({ items: ITEMS });
    expect(instance.part("item", 9)).toBeUndefined();
    expect(instance.part("checkbox", { index: 9 })).toBeUndefined();
  });

  it("puts the tab stop on the first enabled box, or the first chosen one", () => {
    const first = checkboxGroupPrimitive({ items: ITEMS });
    expect(partOf(first, "checkbox", 0).attrs["tabindex"]).toBe(0);
    expect(partOf(first, "checkbox", 1).attrs["tabindex"]).toBe(-1);

    const chosen = checkboxGroupPrimitive({ items: ITEMS, defaultValue: ["push"] });
    expect(partOf(chosen, "checkbox", 2).attrs["tabindex"]).toBe(0);
    expect(chosen.get().activeId).toBe("push");
  });

  it("normalises the set to item order and reports it", () => {
    const onChange = vi.fn();
    const instance = checkboxGroupPrimitive({ items: ITEMS, defaultValue: ["sms"], onChange });
    instance.api.toggle("push");
    expect(onChange).toHaveBeenLastCalledWith(["sms", "push"]);
    instance.api.toggle("email");
    // Item order, never click order.
    expect(onChange).toHaveBeenLastCalledWith(["email", "sms", "push"]);
    expect(instance.api.values()).toEqual(["email", "sms", "push"]);
    instance.api.toggle("sms");
    expect(onChange).toHaveBeenLastCalledWith(["email", "push"]);
    expect(instance.api.values()).toEqual(["email", "push"]);
  });

  it("drops ids no item carries and duplicates", () => {
    const instance = checkboxGroupPrimitive({
      items: ITEMS,
      defaultValue: ["push", "ghost", "push"],
    });
    expect(instance.api.values()).toEqual(["push"]);
  });

  it("never writes a controlled value but still reports", () => {
    const onChange = vi.fn();
    const instance = checkboxGroupPrimitive({ items: ITEMS, value: ["email"], onChange });
    instance.api.toggle("sms");
    expect(onChange).toHaveBeenCalledWith(["email", "sms"]);
    expect(instance.api.values()).toEqual(["email"]);
    instance.update({ value: ["email", "sms"] });
    expect(instance.api.values()).toEqual(["email", "sms"]);
  });

  it("refuses a disabled item or group", () => {
    const onChange = vi.fn();
    const items: PrimitiveCheckboxGroupItem[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
    ];
    const instance = checkboxGroupPrimitive({ items, onChange });
    instance.api.toggle("b");
    expect(onChange).not.toHaveBeenCalled();
    expect(partOf(instance, "checkbox", 1).attrs["aria-disabled"]).toBe("true");
    instance.api.toggle("a");
    expect(onChange).toHaveBeenCalledWith(["a"]);

    const disabled = checkboxGroupPrimitive({ items, disabled: true, onChange });
    disabled.api.toggle("a");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(partOf(disabled, "checkbox", 0).attrs["tabindex"]).toBe(-1);
    expect(disabled.get().activeId).toBe("");
  });

  it("steps the tab stop through enabled boxes and clamps", () => {
    const items: PrimitiveCheckboxGroupItem[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
      { id: "c", label: "C" },
    ];
    const instance = checkboxGroupPrimitive({ items });
    expect(instance.get().activeId).toBe("a");
    instance.api.stepActive(1);
    expect(instance.get().activeId).toBe("c");
    instance.api.stepActive(1);
    expect(instance.get().activeId).toBe("c");
    instance.api.stepActive(-1);
    expect(instance.get().activeId).toBe("a");
    instance.api.stepActive(-1);
    expect(instance.get().activeId).toBe("a");
  });

  it("moves to the edges", () => {
    const instance = checkboxGroupPrimitive({ items: ITEMS });
    instance.api.edgeActive("last");
    expect(instance.get().activeId).toBe("push");
    instance.api.edgeActive("first");
    expect(instance.get().activeId).toBe("email");
  });

  it("moves the tab stop when items or the group's disabled state change", () => {
    const instance = checkboxGroupPrimitive({ items: ITEMS });
    instance.api.setActive("sms");
    instance.update({ items: [{ id: "push", label: "Push" }] });
    expect(instance.get().activeId).toBe("push");
    instance.update({ disabled: true });
    expect(instance.get().activeId).toBe("");
    instance.update({ disabled: false });
    expect(instance.get().activeId).toBe("push");
  });

  it("toggles on Space and moves on the orientation's arrows", () => {
    const onChange = vi.fn();
    const instance = checkboxGroupPrimitive({ items: ITEMS, onChange });
    const control = partOf(instance, "checkbox", 0);
    const space = new KeyboardEvent("keydown", { key: " ", cancelable: true });
    control.on["keydown"]?.(space);
    expect(space.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(["email"]);

    const down = new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true });
    partOf(instance, "checkbox", 0).on["keydown"]?.(down);
    expect(down.defaultPrevented).toBe(true);
    expect(instance.get().activeId).toBe("sms");

    // The horizontal orientation ignores the vertical pair.
    const horizontal = checkboxGroupPrimitive({ items: ITEMS, orientation: "horizontal" });
    const up = new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true });
    partOf(horizontal, "checkbox", 0).on["keydown"]?.(up);
    expect(horizontal.get().activeId).toBe("email");
    const right = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    partOf(horizontal, "checkbox", 0).on["keydown"]?.(right);
    expect(horizontal.get().activeId).toBe("sms");
  });

  it("tracks pointer focus as the tab stop", () => {
    const instance = checkboxGroupPrimitive({ items: ITEMS });
    partOf(instance, "checkbox", 2).on["focus"]?.(new FocusEvent("focus"));
    expect(instance.get().activeId).toBe("push");
  });

  it("toggles from the row's click listener and makes that row active", () => {
    const onChange = vi.fn();
    const instance = checkboxGroupPrimitive({ items: ITEMS, onChange });
    partOf(instance, "item", 1).on["click"]?.(new Event("click"));
    expect(onChange).toHaveBeenCalledWith(["sms"]);
    expect(instance.get().activeId).toBe("sms");
  });

  it("folds the older callback name onto onChange", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const both = checkboxGroupPrimitive({ items: ITEMS, onChange, onValueChange });
    both.emit("onValueChange", ["email"]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();

    const aliasOnly = checkboxGroupPrimitive({ items: ITEMS, onValueChange });
    aliasOnly.api.toggle("email");
    expect(onValueChange).toHaveBeenCalledWith(["email"]);
  });
});
