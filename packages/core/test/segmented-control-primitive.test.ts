import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { segmentedControlPrimitive } from "../src/primitives/segmented-control";
import type { PrimitiveSegmentedControlItem } from "../src/primitives/segmented-control";

// The segmented control's contract without a view: one checked radio button, one
// tab stop, arrows that select, the controlled path, and the alias.

const items: PrimitiveSegmentedControlItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const click = () => new Event("click");

afterEach(() => {
  document.body.innerHTML = "";
});

/** A real root with real buttons, so the keyboard path can be exercised. */
function dom(instance: ReturnType<typeof segmentedControlPrimitive>) {
  const root = document.createElement("div");
  root.setAttribute("data-part", "control");
  const rootPart = instance.part("root");
  if (rootPart?.on["keydown"] !== undefined) {
    const handler = rootPart.on["keydown"];
    root.addEventListener("keydown", (event) => handler(event));
  }
  document.body.append(root);
  const buttons = items.map((item, index) => {
    const button = document.createElement("button");
    button.setAttribute("data-value", item.value);
    const keydown = instance.part("control-item", { index })?.on["keydown"];
    if (keydown !== undefined) {
      button.addEventListener("keydown", (event) => keydown(event));
    }
    root.append(button);
    return button;
  });
  return { root, buttons };
}

function press(target: Element, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

/** The adapter-side direction interpretation a real adapter owns. */
function directionForKey(input: unknown): "ltr" | "rtl" {
  const target = (input as KeyboardEvent).target;
  return target instanceof Element && target.closest("[dir=rtl], [style*='direction: rtl']") !== null
    ? "rtl"
    : "ltr";
}

describe("segmented-control primitive rendering", () => {
  it("renders a group with one checked radio button", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "week", label: "Range" });
    const root = control.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("group");
    expect(root?.attrs["data-slot"]).toBe("segmented-control");
    expect(root?.attrs["data-part"]).toBe("control");
    expect(root?.attrs["aria-label"]).toBe("Range");
    expect(root?.attrs["data-orientation"]).toBe("horizontal");
    expect(root?.attrs["data-value"]).toBe("week");
    expect(root?.attrs["data-count"]).toBe(3);
    const week = control.part("control-item", { index: 1 });
    expect(week?.tag).toBe("button");
    expect(week?.attrs["role"]).toBe("radio");
    expect(week?.attrs["aria-checked"]).toBe("true");
    expect(week?.attrs["data-state"]).toBe("checked");
    expect(week?.attrs["data-value"]).toBe("week");
    expect(week?.attrs["data-slot"]).toBe("segmented-control-item");
    expect(week?.attrs["tabindex"]).toBe(0);
    expect(control.part("control-item", { index: 0 })?.attrs["aria-checked"]).toBe("false");
    expect(control.part("control-item", { index: 0 })?.attrs["tabindex"]).toBe(-1);
    expect(control.part("control-item", { index: 9 })).toBeUndefined();
    control.dispose();
  });

  it("omits aria-label when the host gave none", () => {
    const control = segmentedControlPrimitive({ items });
    expect(control.part("root")?.attrs["aria-label"]).toBeUndefined();
    expect(control.part("root")?.attrs["data-value"]).toBe("");
    control.dispose();
  });

  it("puts the first enabled segment in the tab order when nothing is checked", () => {
    const control = segmentedControlPrimitive({
      items: [{ value: "day", label: "Day", disabled: true }, ...items.slice(1)],
    });
    expect(control.get().activeValue).toBe("week");
    expect(control.part("control-item", { index: 1 })?.attrs["tabindex"]).toBe(0);
    control.dispose();
  });

  it("keeps the control slot identical to the root", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "day" });
    expect(control.part("control")?.attrs).toEqual(control.part("root")?.attrs);
    control.dispose();
  });
});

describe("segmented-control primitive selection", () => {
  it("selects on click and reports once", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "day", onChange });
    control.part("control-item", { index: 2 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("month");
    expect(control.get().selected).toBe("month");
    expect(control.part("root")?.attrs["data-value"]).toBe("month");
    expect(control.part("control-item", { index: 2 })?.attrs["tabindex"]).toBe(0);
    control.dispose();
  });

  it("moves the tab stop without reporting when the checked segment is clicked", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "week", onChange });
    control.part("control-item", { index: 1 })?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();
    expect(control.part("control-item", { index: 1 })?.attrs["tabindex"]).toBe(0);
    control.dispose();
  });

  it("reports but does not apply a change when controlled", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, value: "day", onChange });
    control.part("control-item", { index: 2 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledWith("month");
    expect(control.get().value).toBe("day");
    expect(control.part("root")?.attrs["data-value"]).toBe("day");
    expect(control.part("control-item", { index: 2 })?.attrs["aria-checked"]).toBe("false");
    control.dispose();
  });

  it("folds onValueChange onto onChange", () => {
    const aliasOnly = vi.fn();
    const first = segmentedControlPrimitive({ items, onValueChange: aliasOnly });
    first.part("control-item", { index: 1 })?.on["click"]?.(click());
    expect(aliasOnly).toHaveBeenCalledWith("week");

    const onChange = vi.fn();
    const both = segmentedControlPrimitive({ items, onChange, onValueChange: aliasOnly });
    both.part("control-item", { index: 1 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledTimes(1);
    // Both names passed: the canonical callback wins and the alias is never called.
    expect(aliasOnly).toHaveBeenCalledTimes(1);
    first.dispose();
    both.dispose();
  });

  it("refuses a disabled segment and a disabled control", () => {
    const onChange = vi.fn();
    const mixed = segmentedControlPrimitive({
      items: [
        { value: "day", label: "Day" },
        { value: "week", label: "Week", disabled: true },
      ],
      onChange,
    });
    const disabled = mixed.part("control-item", { index: 1 });
    expect(disabled?.attrs["disabled"]).toBe(true);
    expect(disabled?.attrs["aria-disabled"]).toBe("true");
    expect(disabled?.attrs["data-disabled"]).toBe("");
    disabled?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();

    const all = segmentedControlPrimitive({ items, disabled: true, onChange });
    expect(all.part("root")?.attrs["aria-disabled"]).toBe("true");
    expect(all.part("root")?.attrs["data-disabled"]).toBe("");
    // A disabled control has no tab stop at all, and refuses every segment.
    for (const index of [0, 1, 2]) {
      expect(all.part("control-item", { index })?.attrs["tabindex"]).toBeUndefined();
      expect(all.part("control-item", { index })?.attrs["disabled"]).toBe(true);
    }
    all.part("control-item", { index: 0 })?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();
    mixed.dispose();
    all.dispose();
  });
});

describe("segmented-control primitive keyboard", () => {
  it("moves and selects with the arrows, wrapping at the ends", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "day", onChange });
    const { buttons } = dom(control);
    buttons[0]?.focus();
    expect(press(buttons[0] as Element, "ArrowRight")).toBe(true);
    expect(control.get().selected).toBe("week");
    expect(control.get().activeValue).toBe("week");
    press(buttons[1] as Element, "ArrowRight");
    press(buttons[2] as Element, "ArrowRight");
    expect(control.get().selected).toBe("day");
    press(buttons[0] as Element, "ArrowLeft");
    expect(control.get().selected).toBe("month");
    control.dispose();
  });

  it("goes to the ends with Home and End", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "week" });
    const { buttons } = dom(control);
    press(buttons[1] as Element, "End");
    expect(control.get().selected).toBe("month");
    press(buttons[2] as Element, "Home");
    expect(control.get().selected).toBe("day");
    control.dispose();
  });

  it("selects the focused segment on Space and Enter, claiming the key", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "day", onChange });
    const { buttons } = dom(control);
    expect(press(buttons[2] as Element, " ")).toBe(true);
    expect(control.get().selected).toBe("month");
    expect(press(buttons[1] as Element, "Enter")).toBe(true);
    expect(control.get().selected).toBe("week");
    expect(onChange).toHaveBeenCalledTimes(2);
    control.dispose();
  });

  it("uses Up/Down when vertical and ignores the horizontal pair", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "day", orientation: "vertical" });
    const { buttons } = dom(control);
    expect(control.part("root")?.attrs["data-orientation"]).toBe("vertical");
    expect(press(buttons[0] as Element, "ArrowRight")).toBe(false);
    expect(press(buttons[0] as Element, "ArrowDown")).toBe(true);
    expect(control.get().selected).toBe("week");
    control.dispose();
  });

  it("follows the adapter-supplied reading direction for the horizontal pair", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "day", directionForKey });
    const { root, buttons } = dom(control);
    root.setAttribute("dir", "rtl");
    expect(press(buttons[0] as Element, "ArrowLeft")).toBe(true);
    expect(control.get().selected).toBe("week");
    control.dispose();
  });

  it("reads the DOM reading direction by default and honors an explicit override", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "day" });
    const { root, buttons } = dom(control);
    root.setAttribute("dir", "rtl");
    expect(press(buttons[0] as Element, "ArrowLeft")).toBe(true);
    expect(control.get().selected).toBe("week");
    control.dispose();

    const forced = segmentedControlPrimitive({
      items,
      defaultValue: "day",
      directionForKey: () => "ltr",
    });
    const forcedDom = dom(forced);
    forcedDom.root.setAttribute("dir", "rtl");
    expect(press(forcedDom.buttons[0] as Element, "ArrowRight")).toBe(true);
    expect(forced.get().selected).toBe("week");
    forced.dispose();
  });

  it("refuses every key while disabled", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "day", disabled: true, onChange });
    const { buttons } = dom(control);
    press(buttons[0] as Element, "ArrowRight");
    press(buttons[0] as Element, " ");
    expect(control.get().selected).toBe("day");
    expect(onChange).not.toHaveBeenCalled();
    control.dispose();
  });
});

describe("segmented-control primitive api and updates", () => {
  it("selects and moves through the api", () => {
    const onChange = vi.fn();
    const control = segmentedControlPrimitive({ items, defaultValue: "day", onChange });
    control.api.select("month");
    expect(control.api.value()).toBe("month");
    expect(control.api.activeValue()).toBe("month");
    control.api.select("month");
    expect(onChange).toHaveBeenCalledTimes(1);
    control.api.setActive("week");
    expect(control.api.activeValue()).toBe("week");
    expect(control.api.value()).toBe("month");
    expect(onChange).toHaveBeenCalledTimes(1);
    control.api.step(1);
    expect(control.api.value()).toBe("month");
    control.api.edge("first");
    expect(control.api.value()).toBe("day");
    control.dispose();
  });

  it("follows a new controlled value and moves the tab stop with it", () => {
    const control = segmentedControlPrimitive({ items, value: "day" });
    expect(control.part("control-item", { index: 0 })?.attrs["tabindex"]).toBe(0);
    control.update({ value: "month" });
    expect(control.get().value).toBe("month");
    expect(control.part("control-item", { index: 2 })?.attrs["tabindex"]).toBe(0);
    expect(control.part("control-item", { index: 0 })?.attrs["tabindex"]).toBe(-1);
    control.dispose();
  });

  it("keeps the tab stop where the user moved it when the host changes the value", () => {
    const control = segmentedControlPrimitive({ items, value: "day" });
    control.api.setActive("week");
    control.update({ value: "month" });
    expect(control.get().value).toBe("month");
    expect(control.get().activeValue).toBe("week");
    control.dispose();
  });

  it("shows no selection and falls back to the first enabled segment when the item goes", () => {
    const control = segmentedControlPrimitive({ items, defaultValue: "week" });
    control.update({
      items: [
        { value: "day", label: "Day" },
        { value: "month", label: "Month" },
      ],
    });
    expect(control.part("root")?.attrs["data-value"]).toBe("week");
    expect(control.part("control-item", { index: 0 })?.attrs["aria-checked"]).toBe("false");
    expect(control.part("control-item", { index: 0 })?.attrs["tabindex"]).toBe(0);
    control.dispose();
  });

  it("latches a controlled value the host removes", () => {
    const control = segmentedControlPrimitive({ items, value: "week" });
    control.update({ value: undefined });
    expect(control.get().value).toBe("week");
    control.part("control-item", { index: 0 })?.on["click"]?.(click());
    expect(control.get().value).toBe("week");
    expect(control.part("root")?.attrs["data-value"]).toBe("week");
    control.dispose();
  });
});
