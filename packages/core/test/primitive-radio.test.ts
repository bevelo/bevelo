import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { radioPrimitive } from "../src/primitives/radio";
import type { PrimitiveRadioItem } from "../src/primitives/radio";

afterEach(() => {
  document.body.innerHTML = "";
});

const ITEMS: readonly PrimitiveRadioItem[] = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Bravo" },
  { value: "c", label: "Charlie", disabled: true },
];

/** A listener attached to a real element, so `closest` works like a browser. */
function mountGroup(instance: ReturnType<typeof radioPrimitive>, tag = "div"): HTMLElement {
  const root = document.createElement(tag);
  root.setAttribute("role", "radiogroup");
  const radio = document.createElement("span");
  radio.setAttribute("role", "radio");
  radio.setAttribute("data-value", "a");
  radio.tabIndex = 0;
  root.append(radio);
  document.body.append(root);
  const keydown = instance.part("root")?.on["keydown"];
  if (keydown !== undefined) {
    root.addEventListener("keydown", keydown);
  }
  return root;
}

describe("radio primitive: structure", () => {
  it("renders the group's role, name and state hooks", () => {
    const instance = radioPrimitive({
      label: "Size",
      items: ITEMS,
      orientation: "horizontal",
      readOnly: true,
      invalid: true,
    });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("radiogroup");
    expect(root?.attrs["aria-label"]).toBe("Size");
    expect(root?.attrs["data-slot"]).toBe("radio-group");
    expect(root?.attrs["data-part"]).toBe("group");
    expect(root?.attrs["data-orientation"]).toBe("horizontal");
    expect(root?.attrs["aria-readonly"]).toBe("true");
    expect(root?.attrs["aria-invalid"]).toBe("true");
  });

  it("writes role, name, state and the roving tabindex on every control", () => {
    const instance = radioPrimitive({ items: ITEMS, defaultValue: "b" });
    const a = instance.part("radio", 0);
    const b = instance.part("radio", 1);
    const c = instance.part("radio", 2);
    expect(a?.tag).toBe("span");
    expect(a?.attrs["role"]).toBe("radio");
    expect(a?.attrs["aria-checked"]).toBe("false");
    expect(a?.attrs["aria-label"]).toBe("Alpha");
    expect(a?.attrs["data-value"]).toBe("a");
    expect(a?.attrs["data-state"]).toBe("unchecked");
    expect(a?.attrs["data-unchecked"]).toBe("");
    expect(a?.attrs["tabindex"]).toBe(-1);
    expect(b?.attrs["aria-checked"]).toBe("true");
    expect(b?.attrs["data-checked"]).toBe("");
    expect(b?.attrs["tabindex"]).toBe(0);
    // The disabled radio is never the tab stop and says so.
    expect(c?.attrs["aria-disabled"]).toBe("true");
    expect(c?.attrs["tabindex"]).toBe(-1);
    expect(instance.part("radio", 3)).toBeUndefined();
  });

  it("gates the indicator on the host's flag and the text/description slots on the item", () => {
    const bare = radioPrimitive({ items: ITEMS });
    expect(bare.part("indicator", 0)).toBeUndefined();
    expect(bare.part("description", 0)).toBeUndefined();
    expect(bare.part("icon", 0)).toBeUndefined();
    const labelled = radioPrimitive({
      items: [
        { value: "a", label: "Alpha", description: "First", icon: [{ tag: "i" }] },
        ...ITEMS.slice(1),
      ],
      indicator: true,
    });
    expect(labelled.part("indicator", 0)?.attrs["data-indicator"]).toBe("");
    expect(labelled.part("indicator", 0)?.attrs["data-slot"]).toBe("radio-indicator");
    expect(labelled.part("description", 0)?.attrs["data-description"]).toBe("");
    expect(labelled.part("icon", 0)?.attrs["data-icon"]).toBe("");
    expect(labelled.part("icon", 0)?.attrs["aria-hidden"]).toBe("true");
    expect(labelled.part("label-text", 0)?.state).toEqual({ label: "Alpha" });
    const row = labelled.part("label", 0);
    expect(row?.tag).toBe("label");
    expect(row?.attrs["data-slot"]).toBe("label");
    expect(row?.attrs["data-state"]).toBe("unchecked");
  });
});

describe("radio primitive: selection", () => {
  it("selects, reports and records focus in the uncontrolled group", () => {
    const onChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, onChange });
    expect(instance.api.value()).toBe("");
    instance.api.select("a");
    expect(instance.api.value()).toBe("a");
    expect(instance.api.focused()).toBe("a");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("a");
    expect(instance.part("radio", 0)?.attrs["aria-checked"]).toBe("true");
    expect(instance.part("radio", 1)?.attrs["tabindex"]).toBe(-1);
  });

  it("reports a controlled gesture without writing the host's value", () => {
    const onChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, value: "b", onChange });
    instance.api.select("a");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("a");
    expect(instance.api.value()).toBe("b");
    // The kernel latches the controlled field: dropping the prop does not turn
    // the group uncontrolled.
    instance.update({ value: undefined });
    expect(instance.api.value()).toBe("b");
    expect(instance.part("radio", 1)?.attrs["aria-checked"]).toBe("true");
  });

  it("folds onValueChange onto onChange", () => {
    const onValueChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, onValueChange });
    instance.api.select("b");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("b");
  });

  it("refuses a disabled radio and a disabled group", () => {
    const onChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, onChange });
    instance.api.select("c");
    expect(instance.api.value()).toBe("");
    instance.api.select("a");
    onChange.mockClear();
    instance.update({ disabled: true });
    instance.api.select("b");
    expect(instance.api.value()).toBe("a");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("moves focus and selects with the arrows, skipping disabled radios and looping", () => {
    const instance = radioPrimitive({ items: ITEMS });
    // With nothing chosen the tab stop starts on "a", so one step lands on "b"
    // and selects it: the arrows move *and* select.
    instance.api.step(1);
    expect(instance.api.value()).toBe("b");
    // "c" is disabled, so the movement wraps to the first enabled radio.
    instance.api.step(1);
    expect(instance.api.value()).toBe("a");
    instance.api.step(-1);
    expect(instance.api.value()).toBe("b");
  });

  it("stops at the ends when loop is off", () => {
    const instance = radioPrimitive({ items: ITEMS, loop: false });
    instance.api.jump("last");
    // At the end the movement clamps instead of wrapping, and still selects.
    instance.api.step(1);
    expect(instance.api.value()).toBe("b");
    expect(instance.api.focused()).toBe("b");
    instance.api.step(-1);
    expect(instance.api.value()).toBe("a");
    expect(instance.api.focused()).toBe("a");
  });

  it("moves focus without selecting on Home and End", () => {
    const instance = radioPrimitive({ items: ITEMS, defaultValue: "b" });
    instance.api.jump("first");
    expect(instance.api.focused()).toBe("a");
    expect(instance.api.value()).toBe("b");
    instance.api.jump("last");
    expect(instance.api.focused()).toBe("b");
    expect(instance.api.value()).toBe("b");
  });

  it("keeps focus movement but refuses the value while readOnly", () => {
    const onChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, defaultValue: "a", readOnly: true, onChange });
    instance.api.step(1);
    expect(instance.api.focused()).toBe("b");
    expect(instance.api.value()).toBe("a");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("radio primitive: keyboard", () => {
  it("moves and selects on the oriented arrows", () => {
    const onChange = vi.fn();
    const instance = radioPrimitive({ items: ITEMS, defaultValue: "a", onChange });
    const root = mountGroup(instance);
    const down = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    root.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(instance.api.value()).toBe("b");
    expect(onChange).toHaveBeenLastCalledWith("b");
  });

  it("ignores the cross axis in a vertical group", () => {
    const instance = radioPrimitive({ items: ITEMS, defaultValue: "a" });
    const root = mountGroup(instance);
    const right = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
    root.dispatchEvent(right);
    expect(right.defaultPrevented).toBe(false);
    expect(instance.api.value()).toBe("a");
  });

  it("jumps focus on Home and End and selects the tab stop on Space", () => {
    const instance = radioPrimitive({ items: ITEMS });
    const root = mountGroup(instance);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
    expect(instance.api.focused()).toBe("b");
    expect(instance.api.value()).toBe("");
    root.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    expect(instance.api.value()).toBe("b");
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }));
    expect(instance.api.focused()).toBe("a");
    expect(instance.api.value()).toBe("b");
  });

  it("uses the adapter-provided reading direction for horizontal arrows", () => {
    const four: readonly PrimitiveRadioItem[] = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Bravo" },
      { value: "c", label: "Charlie" },
      { value: "d", label: "Delta" },
    ];
    const rtl = radioPrimitive({
      items: four,
      defaultValue: "b",
      orientation: "horizontal",
      directionForKey: () => "rtl",
    });
    const rtlRoot = mountGroup(rtl);
    rtlRoot.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    expect(rtl.api.value()).toBe("a");

    const ltr = radioPrimitive({
      items: four,
      defaultValue: "b",
      orientation: "horizontal",
      directionForKey: () => "ltr",
    });
    const ltrRoot = mountGroup(ltr);
    ltrRoot.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    expect(ltr.api.value()).toBe("c");
  });
});

describe("radio primitive: form carriers", () => {
  it("renders one hidden radio per item when the host names the field", () => {
    const instance = radioPrimitive({ items: ITEMS, name: "size", defaultValue: "b" });
    const a = instance.part("input", 0);
    const b = instance.part("input", 1);
    expect(a?.tag).toBe("input");
    expect(a?.attrs).toMatchObject({
      type: "radio",
      hidden: true,
      name: "size",
      value: "a",
      checked: false,
      "data-part": "input",
      "data-slot": "radio-input",
    });
    expect(b?.attrs["checked"]).toBe(true);
    expect(instance.part("input", 2)?.attrs["disabled"]).toBe(true);
  });

  it("renders no carrier when the group is unnamed", () => {
    const instance = radioPrimitive({ items: ITEMS });
    expect(instance.part("input", 0)).toBeUndefined();
  });
});
