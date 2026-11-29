import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toggleGroupPrimitive } from "../src/primitives/toggle-group";
import type { PrimitiveToggleGroupItem } from "../src/primitives/toggle-group";

// The toggle group's contract without a view: a set of pressed buttons, one tab
// stop, arrows that only move focus, the controlled path, the alias and the icon
// slot.

const items: PrimitiveToggleGroupItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

const click = () => new Event("click");

afterEach(() => {
  document.body.innerHTML = "";
});

function dom(_instance: ReturnType<typeof toggleGroupPrimitive>) {
  const root = document.createElement("div");
  document.body.append(root);
  const buttons = items.map((item) => {
    const button = document.createElement("button");
    button.setAttribute("data-value", item.value);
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

const pressed = (instance: ReturnType<typeof toggleGroupPrimitive>): string[] =>
  [0, 1, 2]
    .map((index) => instance.part("toggle", { index }))
    .filter((part) => part?.attrs["aria-pressed"] === "true")
    .map((part) => String(part?.attrs["data-value"]));

describe("toggle-group primitive rendering", () => {
  it("renders a group of unpressed toggle buttons with one tab stop", () => {
    const group = toggleGroupPrimitive({ items, label: "Formatting" });
    const root = group.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("group");
    expect(root?.attrs["data-slot"]).toBe("toggle-group");
    expect(root?.attrs["data-part"]).toBe("group");
    expect(root?.attrs["aria-label"]).toBe("Formatting");
    expect(root?.attrs["aria-orientation"]).toBe("horizontal");
    expect(root?.attrs["data-type"]).toBe("single");
    const first = group.part("toggle", { index: 0 });
    expect(first?.tag).toBe("button");
    expect(first?.attrs["type"]).toBe("button");
    expect(first?.attrs["data-slot"]).toBe("toggle");
    expect(first?.attrs["data-part"]).toBe("toggle");
    expect(first?.attrs["aria-pressed"]).toBe("false");
    expect(first?.attrs["data-state"]).toBe("off");
    expect(first?.attrs["tabindex"]).toBe(0);
    expect(group.part("toggle", { index: 1 })?.attrs["tabindex"]).toBe(-1);
    expect(group.part("toggle", { index: 3 })).toBeUndefined();
    group.dispose();
  });

  it("puts the id on the group and names the group from the label", () => {
    const named = toggleGroupPrimitive({ items, id: "formatting" });
    expect(named.part("root")?.attrs["id"]).toBe("formatting");
    expect(named.part("root")?.attrs["aria-label"]).toBeUndefined();
    const plain = toggleGroupPrimitive({ items });
    expect(plain.part("root")?.attrs["id"]).toBeUndefined();
    named.dispose();
    plain.dispose();
  });

  it("keeps the group slot identical to the root", () => {
    const group = toggleGroupPrimitive({ items, id: "formatting" });
    expect(group.part("group")?.attrs).toEqual(group.part("root")?.attrs);
    group.dispose();
  });

  it("prefers a pressed button for the tab stop", () => {
    const group = toggleGroupPrimitive({ items, type: "multiple", defaultValue: ["italic"] });
    expect(group.get().focused).toBe("");
    expect(group.part("toggle", { index: 0 })?.attrs["tabindex"]).toBe(-1);
    expect(group.part("toggle", { index: 1 })?.attrs["tabindex"]).toBe(0);
    group.dispose();
  });

  it("renders the icon slot only when the item has one", () => {
    const group = toggleGroupPrimitive({
      items: [
        { value: "bold", label: "Bold", icon: [{ tag: "span" }] },
        { value: "italic", label: "Italic" },
      ],
    });
    const icon = group.part("icon", { index: 0 });
    expect(icon?.tag).toBe("span");
    expect(icon?.attrs["aria-hidden"]).toBe("true");
    expect(icon?.attrs["data-icon"]).toBe("");
    expect(icon?.attrs["data-slot"]).toBe("toggle-icon");
    expect(icon?.attrs["data-part"]).toBe("icon");
    expect(group.part("icon", { index: 1 })).toBeUndefined();
    group.dispose();
  });
});

describe("toggle-group primitive selection", () => {
  it("replaces the pressed button in single mode and lets it be released", () => {
    const onChange = vi.fn();
    const group = toggleGroupPrimitive({ items, onChange });
    group.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(pressed(group)).toEqual(["bold"]);
    expect(group.api.values()).toEqual(["bold"]);
    group.part("toggle", { index: 1 })?.on["click"]?.(click());
    expect(pressed(group)).toEqual(["italic"]);
    group.part("toggle", { index: 1 })?.on["click"]?.(click());
    expect(pressed(group)).toEqual([]);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(onChange).toHaveBeenCalledTimes(3);
    group.dispose();
  });

  it("keeps a set in multiple mode", () => {
    const group = toggleGroupPrimitive({ items, type: "multiple" });
    group.part("toggle", { index: 0 })?.on["click"]?.(click());
    group.part("toggle", { index: 2 })?.on["click"]?.(click());
    expect(group.api.values()).toEqual(["bold", "underline"]);
    group.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(group.api.values()).toEqual(["underline"]);
    group.dispose();
  });

  it("normalises the reported list to at most one value in single mode", () => {
    const group = toggleGroupPrimitive({ items, type: "single", value: ["bold", "italic"] });
    expect(group.api.values()).toEqual(["bold"]);
    expect(pressed(group)).toEqual(["bold"]);
    group.dispose();
  });

  it("reports but does not apply a press when controlled", () => {
    const onChange = vi.fn();
    const group = toggleGroupPrimitive({ items, type: "multiple", value: [], onChange });
    group.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledWith(["bold"]);
    expect(pressed(group)).toEqual([]);
    group.update({ value: ["bold"] });
    expect(pressed(group)).toEqual(["bold"]);
    group.dispose();
  });

  it("refuses a disabled button and a disabled group", () => {
    const onChange = vi.fn();
    const mixed = toggleGroupPrimitive({
      items: [
        { value: "bold", label: "Bold" },
        { value: "italic", label: "Italic", disabled: true },
      ],
      onChange,
    });
    const disabled = mixed.part("toggle", { index: 1 });
    expect(disabled?.attrs["aria-disabled"]).toBe("true");
    expect(disabled?.attrs["data-disabled"]).toBe("");
    disabled?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();

    const all = toggleGroupPrimitive({ items, disabled: true, onChange });
    expect(all.part("root")?.attrs["data-disabled"]).toBe("");
    for (const index of [0, 1, 2]) {
      expect(all.part("toggle", { index })?.attrs["aria-disabled"]).toBe("true");
      expect(all.part("toggle", { index })?.attrs["tabindex"]).toBe(-1);
    }
    all.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(onChange).not.toHaveBeenCalled();
    mixed.dispose();
    all.dispose();
  });

  it("folds onValueChange onto onChange", () => {
    const aliasOnly = vi.fn();
    const first = toggleGroupPrimitive({ items, onValueChange: aliasOnly });
    first.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(aliasOnly).toHaveBeenCalledWith(["bold"]);

    const onChange = vi.fn();
    const both = toggleGroupPrimitive({ items, onChange, onValueChange: aliasOnly });
    both.part("toggle", { index: 0 })?.on["click"]?.(click());
    expect(onChange).toHaveBeenCalledTimes(1);
    // Both names passed: the canonical callback wins and the alias is never called.
    expect(aliasOnly).toHaveBeenCalledTimes(1);
    first.dispose();
    both.dispose();
  });
});

describe("toggle-group primitive keyboard", () => {
  it("toggles on Enter and Space and claims the key", () => {
    const group = toggleGroupPrimitive({ items });
    const { buttons } = dom(group);
    const keydown = group.part("toggle", { index: 0 })?.on["keydown"];
    buttons[0]?.addEventListener("keydown", (event) => keydown?.(event));
    expect(press(buttons[0] as Element, "Enter")).toBe(true);
    expect(group.api.values()).toEqual(["bold"]);
    expect(press(buttons[0] as Element, " ")).toBe(true);
    expect(group.api.values()).toEqual([]);
    group.dispose();
  });

  it("moves focus without changing the value and clamps at the ends", () => {
    const onChange = vi.fn();
    const group = toggleGroupPrimitive({ items, onChange });
    const { buttons } = dom(group);
    const keydown = (index: number) => group.part("toggle", { index })?.on["keydown"];
    buttons[0]?.addEventListener("keydown", (event) => keydown(0)?.(event));
    buttons[1]?.addEventListener("keydown", (event) => keydown(1)?.(event));
    buttons[2]?.addEventListener("keydown", (event) => keydown(2)?.(event));
    expect(press(buttons[0] as Element, "ArrowRight")).toBe(true);
    expect(group.api.focusValue()).toBe("italic");
    expect(group.part("toggle", { index: 1 })?.attrs["tabindex"]).toBe(0);
    press(buttons[1] as Element, "ArrowRight");
    press(buttons[2] as Element, "ArrowRight");
    // The end of the group clamps.
    expect(group.api.focusValue()).toBe("underline");
    press(buttons[2] as Element, "ArrowLeft");
    expect(group.api.focusValue()).toBe("italic");
    expect(onChange).not.toHaveBeenCalled();
    group.dispose();
  });

  it("goes to the ends with Home and End", () => {
    const group = toggleGroupPrimitive({ items });
    const { buttons } = dom(group);
    buttons[0]?.addEventListener("keydown", (event) =>
      group.part("toggle", { index: 0 })?.on["keydown"]?.(event),
    );
    press(buttons[0] as Element, "End");
    expect(group.api.focusValue()).toBe("underline");
    press(buttons[0] as Element, "Home");
    expect(group.api.focusValue()).toBe("bold");
    group.dispose();
  });

  it("uses Up/Down when vertical", () => {
    const group = toggleGroupPrimitive({ items, orientation: "vertical" });
    const { buttons } = dom(group);
    buttons[0]?.addEventListener("keydown", (event) =>
      group.part("toggle", { index: 0 })?.on["keydown"]?.(event),
    );
    expect(group.part("root")?.attrs["data-orientation"]).toBe("vertical");
    expect(press(buttons[0] as Element, "ArrowRight")).toBe(false);
    expect(press(buttons[0] as Element, "ArrowDown")).toBe(true);
    expect(group.api.focusValue()).toBe("italic");
    group.dispose();
  });

  it("skips a disabled button when moving", () => {
    const group = toggleGroupPrimitive({
      items: [
        { value: "bold", label: "Bold" },
        { value: "italic", label: "Italic", disabled: true },
        { value: "underline", label: "Underline" },
      ],
    });
    group.api.setFocus("bold");
    group.api.stepFocus(1);
    expect(group.api.focusValue()).toBe("underline");
    group.dispose();
  });

  it("takes the tab stop from a pointer focus without pressing", () => {
    const onChange = vi.fn();
    const group = toggleGroupPrimitive({ items, onChange });
    group.part("toggle", { index: 2 })?.on["focus"]?.(new Event("focus"));
    expect(group.api.focusValue()).toBe("underline");
    expect(group.part("toggle", { index: 2 })?.attrs["tabindex"]).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    group.dispose();
  });
});

describe("toggle-group primitive api and updates", () => {
  it("toggles and reports through the api", () => {
    const onChange = vi.fn();
    const group = toggleGroupPrimitive({ items, type: "multiple", onChange });
    group.api.toggle("bold");
    expect(group.api.values()).toEqual(["bold"]);
    group.api.toggle("bold");
    expect(group.api.values()).toEqual([]);
    group.api.toggle("missing");
    expect(onChange).toHaveBeenCalledTimes(2);
    group.api.edgeFocus("last");
    expect(group.api.focusValue()).toBe("underline");
    group.api.edgeFocus("first");
    expect(group.api.focusValue()).toBe("bold");
    group.dispose();
  });

  it("normalises a changed type on read without losing the uncontrolled list", () => {
    const group = toggleGroupPrimitive({ items, type: "multiple", defaultValue: ["bold", "italic"] });
    expect(group.api.values()).toEqual(["bold", "italic"]);
    group.update({ type: "single" });
    expect(group.api.values()).toEqual(["bold"]);
    expect(pressed(group)).toEqual(["bold"]);
    group.dispose();
  });

  it("recomputes the tab stop when the focused button disappears", () => {
    const group = toggleGroupPrimitive({ items, defaultValue: ["italic"] });
    group.api.setFocus("underline");
    expect(group.part("toggle", { index: 2 })?.attrs["tabindex"]).toBe(0);
    group.update({ items: items.slice(0, 2) });
    // "underline" is gone, so the pressed button is the tab stop again.
    expect(group.part("toggle", { index: 1 })?.attrs["tabindex"]).toBe(0);
    group.dispose();
  });
});
