import { describe, expect, it, vi } from "vite-plus/test";
import { togglePrimitive } from "../src/primitives/toggle";

// A toggle's contract without a view: the value, the alias, the disabled guard
// and the two attributes the button needs.

const click = () => new Event("click");

describe("toggle primitive state", () => {
  it("starts unpressed, in the native button shape", () => {
    const toggle = togglePrimitive({ label: "Bold" });
    const root = toggle.part("root");
    expect(root?.tag).toBe("button");
    expect(root?.attrs["type"]).toBe("button");
    expect(root?.attrs["data-slot"]).toBe("toggle");
    expect(root?.attrs["data-part"]).toBe("toggle");
    expect(root?.attrs["aria-pressed"]).toBe("false");
    expect(root?.attrs["data-state"]).toBe("off");
    expect(root?.attrs["disabled"]).toBeUndefined();
    toggle.dispose();
  });

  it("starts pressed from defaultPressed", () => {
    const toggle = togglePrimitive({ defaultPressed: true });
    expect(toggle.get().pressed).toBe(true);
    expect(toggle.part("root")?.attrs["aria-pressed"]).toBe("true");
    expect(toggle.part("root")?.attrs["data-state"]).toBe("on");
    toggle.dispose();
  });

  it("toggles on a click and reports each value once", () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ label: "Bold", onChange });
    toggle.part("root")?.on["click"]?.(click());
    expect(toggle.get().pressed).toBe(true);
    expect(toggle.part("root")?.attrs["aria-pressed"]).toBe("true");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true);
    toggle.part("root")?.on["click"]?.(click());
    expect(toggle.get().pressed).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(false);
    toggle.dispose();
  });

  it("folds the older onPressedChange onto onChange", () => {
    const onChange = vi.fn();
    const aliasOnly = vi.fn();
    const toggle = togglePrimitive({ onPressedChange: aliasOnly });
    toggle.part("root")?.on["click"]?.(click());
    expect(aliasOnly).toHaveBeenCalledWith(true);
    toggle.dispose();

    const both = togglePrimitive({ onChange, onPressedChange: aliasOnly });
    both.part("root")?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(aliasOnly).toHaveBeenCalledTimes(1);
    both.dispose();
  });

  it("refuses every activation path while disabled", () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ disabled: true, onChange });
    const root = toggle.part("root");
    expect(root?.attrs["disabled"]).toBe(true);
    expect(root?.attrs["aria-disabled"]).toBe("true");
    expect(root?.attrs["data-disabled"]).toBe("");
    root?.on["click"]?.(click());
    toggle.api.press();
    expect(toggle.get().pressed).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    toggle.dispose();
  });
});

describe("toggle primitive controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ pressed: false, onChange });
    toggle.part("root")?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle.get().pressed).toBe(false);
    expect(toggle.part("root")?.attrs["aria-pressed"]).toBe("false");
    toggle.dispose();
  });

  it("follows the host value through update", () => {
    const toggle = togglePrimitive({ pressed: false });
    toggle.update({ pressed: true });
    expect(toggle.get().pressed).toBe(true);
    toggle.update({ pressed: false });
    expect(toggle.get().pressed).toBe(false);
    toggle.dispose();
  });

  it("stays controlled when the value is removed, as the kernel latches it", () => {
    const toggle = togglePrimitive({ pressed: true });
    toggle.update({ pressed: undefined });
    expect(toggle.get().pressed).toBe(true);
    toggle.part("root")?.on["click"]?.(click());
    expect(toggle.get().pressed).toBe(true);
    toggle.dispose();
  });
});

describe("toggle primitive api", () => {
  it("presses, reports the value, and exposes it", () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ onChange });
    toggle.api.press();
    expect(toggle.api.pressed).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    toggle.api.press();
    expect(toggle.api.pressed).toBe(false);
    toggle.dispose();
  });

  it("sets the value from the host channel regardless of disabled, without reporting", () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ disabled: true, onChange });
    toggle.api.setPressed(true);
    expect(toggle.api.pressed).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    toggle.dispose();
  });
});

describe("toggle primitive icon", () => {
  it("is decoration when the label names the button", () => {
    const toggle = togglePrimitive({ label: "Bold" });
    expect(toggle.part("icon")?.attrs["data-icon"]).toBe("");
    expect(toggle.part("icon")?.attrs["data-slot"]).toBe("toggle-icon");
    expect(toggle.part("icon")?.attrs["data-part"]).toBe("icon");
    expect(toggle.part("icon")?.attrs["aria-hidden"]).toBe("true");
    toggle.dispose();
  });

  it("carries the name when nothing else does", () => {
    const toggle = togglePrimitive({});
    expect(toggle.part("icon")?.attrs["aria-hidden"]).toBeUndefined();
    toggle.dispose();
  });

  it("is named by ariaLabel or labelledBy too", () => {
    const aria = togglePrimitive({ ariaLabel: "Bold" });
    expect(aria.part("icon")?.attrs["aria-hidden"]).toBe("true");
    expect(aria.part("root")?.attrs["aria-label"]).toBe("Bold");
    aria.dispose();

    const labelled = togglePrimitive({ labelledBy: "bold-label" });
    expect(labelled.part("icon")?.attrs["aria-hidden"]).toBe("true");
    expect(labelled.part("root")?.attrs["aria-labelledby"]).toBe("bold-label");
    labelled.dispose();
  });
});

describe("toggle primitive parts", () => {
  it("publishes the root under both names the surfaces use", () => {
    const toggle = togglePrimitive({ defaultPressed: true });
    const root = toggle.part("root");
    const surface = toggle.part("toggle");
    expect(surface?.tag).toBe("button");
    expect(surface?.attrs).toEqual(root?.attrs);
    toggle.part("toggle")?.on["click"]?.(click());
    expect(toggle.get().pressed).toBe(false);
    toggle.dispose();
  });
});
