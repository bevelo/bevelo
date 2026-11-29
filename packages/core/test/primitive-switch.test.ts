// The switch primitive: parts, state and api, with no adapter and no element
// created by the kernel.

import { describe, expect, it, vi } from "vite-plus/test";
import { switchPrimitive } from "../src/primitives/switch";
import type { PrimitiveInstance } from "../src/primitive";
import type {
  PrimitiveSwitchApi,
  PrimitiveSwitchOptions,
  PrimitiveSwitchState,
} from "../src/primitives/switch";

type SwitchInstance = PrimitiveInstance<
  PrimitiveSwitchOptions,
  PrimitiveSwitchState,
  PrimitiveSwitchApi
>;

const rootOf = (instance: SwitchInstance) => {
  const part = instance.part("root");
  if (part === undefined) {
    throw new Error("no root part");
  }
  return part;
};

const key = (instance: SwitchInstance, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  rootOf(instance).on["keydown"]?.(event);
  return event;
};

describe("switch primitive", () => {
  it("renders the bare control in the reference markup", () => {
    const instance = switchPrimitive({ ariaLabel: "Wi-Fi" });
    const root = rootOf(instance);
    expect(root.tag).toBe("button");
    expect(root.attrs["type"]).toBe("button");
    expect(root.attrs["role"]).toBe("switch");
    expect(root.attrs["data-slot"]).toBe("switch");
    expect(root.attrs["data-part"]).toBeUndefined();
    expect(root.attrs["aria-checked"]).toBe("false");
    expect(root.attrs["aria-label"]).toBe("Wi-Fi");
    expect(root.attrs["tabindex"]).toBe(0);
    expect(root.attrs["data-state"]).toBe("off");
    expect(root.state).toMatchObject({ checked: false, state: "off", labelled: false });
  });

  it("has a thumb part with the shared stylesheet hooks", () => {
    const instance = switchPrimitive({});
    const thumb = instance.part("thumb");
    expect(thumb?.tag).toBe("span");
    expect(thumb?.attrs["aria-hidden"]).toBe("true");
    expect(thumb?.attrs["data-thumb"]).toBe("");
    expect(thumb?.attrs["data-part"]).toBe("thumb");
    expect(thumb?.attrs["data-slot"]).toBe("switch-thumb");
    expect(thumb?.attrs["data-state"]).toBe("off");
  });

  it("adds the label row when label is given at creation", () => {
    const instance = switchPrimitive({ label: "Wi-Fi" });
    const label = instance.part("label");
    expect(label?.tag).toBe("label");
    expect(label?.attrs["data-slot"]).toBe("label");
    const text = instance.part("label-text");
    expect(text?.tag).toBe("span");
    expect(text?.attrs["data-label"]).toBe("");
    expect(text?.state).toEqual({ label: "Wi-Fi" });
    // The control inside the row carries the part marker; the row is the root.
    expect(rootOf(instance).attrs["data-part"]).toBe("switch");
    expect(instance.part("root")?.state).toMatchObject({ labelled: true });
  });

  it("keeps the shape it was created with", () => {
    const instance = switchPrimitive({ label: "Wi-Fi" });
    instance.update({ label: "" });
    expect(instance.part("label")).toBeDefined();
    expect(rootOf(instance).attrs["data-part"]).toBe("switch");

    const bare = switchPrimitive({});
    bare.update({ label: "Wi-Fi" });
    expect(bare.part("label")).toBeUndefined();
    expect(rootOf(bare).attrs["data-part"]).toBeUndefined();
  });

  it("toggles from the click listener and reports the next state", () => {
    const onChange = vi.fn();
    const instance = switchPrimitive({ onChange });
    rootOf(instance).on["click"]?.(new Event("click"));
    expect(instance.get().checked).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(rootOf(instance).attrs["aria-checked"]).toBe("true");
  });

  it("folds the older callback name onto onChange", () => {
    const onChange = vi.fn();
    const onCheckedChange = vi.fn();
    const both = switchPrimitive({ onChange, onCheckedChange });
    both.emit("onCheckedChange", true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).not.toHaveBeenCalled();

    const aliasOnly = switchPrimitive({ onCheckedChange });
    aliasOnly.api.toggle();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("reports a controlled change without writing it", () => {
    const onChange = vi.fn();
    const instance = switchPrimitive({ checked: false, onChange });
    instance.api.toggle();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(instance.get().checked).toBe(false);
    instance.update({ checked: true });
    expect(instance.get().checked).toBe(true);
  });

  it("refuses a disabled or read-only switch", () => {
    const onChange = vi.fn();
    const disabled = switchPrimitive({ disabled: true, onChange });
    expect(rootOf(disabled).attrs["aria-disabled"]).toBe("true");
    expect(rootOf(disabled).attrs["tabindex"]).toBe(-1);
    disabled.api.toggle();
    expect(disabled.get().checked).toBe(false);

    const readOnly = switchPrimitive({ readOnly: true, onChange });
    expect(rootOf(readOnly).attrs["aria-readonly"]).toBe("true");
    readOnly.api.toggle();
    expect(readOnly.get().checked).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("toggles on Space and suppresses Enter", () => {
    const instance = switchPrimitive({});
    const enter = key(instance, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(instance.get().checked).toBe(false);
    const space = key(instance, " ");
    expect(space.defaultPrevented).toBe(true);
    expect(instance.get().checked).toBe(true);
  });

  it("renders the form carrier only when named", () => {
    const unnamed = switchPrimitive({});
    expect(unnamed.part("input")).toBeUndefined();

    const named = switchPrimitive({ name: "wifi", value: "on", checked: true, disabled: true });
    const input = named.part("input");
    expect(input?.tag).toBe("input");
    expect(input?.attrs["type"]).toBe("checkbox");
    expect(input?.attrs["name"]).toBe("wifi");
    expect(input?.attrs["value"]).toBe("on");
    expect(input?.attrs["checked"]).toBe(true);
    expect(input?.attrs["disabled"]).toBe(true);
    expect(input?.attrs["hidden"]).toBe(true);
    expect(input?.attrs["aria-hidden"]).toBe("true");
    expect(input?.attrs["tabindex"]).toBe(-1);
    expect(input?.attrs["data-form-value"]).toBe("");
    expect(input?.attrs["data-slot"]).toBe("switch-input");
  });

  it("omits the carrier's value when the host gives none, and keeps a form target", () => {
    const instance = switchPrimitive({ name: "wifi", form: "settings" });
    const input = instance.part("input");
    expect(input?.attrs["value"]).toBeUndefined();
    expect(input?.attrs["form"]).toBe("settings");
  });

  it("marks a custom indicator instead of the drawn thumb", () => {
    const instance = switchPrimitive({ indicator: true });
    const thumb = instance.part("thumb");
    expect(thumb?.attrs["data-indicator"]).toBe("");
    expect(thumb?.attrs["data-thumb"]).toBeUndefined();
  });

  it("exposes the view component's imperative names", () => {
    const instance = switchPrimitive({});
    expect(instance.api.getChecked()).toBe(false);
    expect(instance.api.checked()).toBe(false);
    instance.api.setChecked(true);
    expect(instance.api.checked()).toBe(true);
    // setChecked is a no-op when the value already matches.
    const onChange = vi.fn();
    instance.update({ onChange });
    instance.api.setChecked(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
