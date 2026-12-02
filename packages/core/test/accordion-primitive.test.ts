import { describe, expect, it, vi } from "vite-plus/test";
import { accordionPrimitive } from "../src/primitives/accordion";

// An accordion's contract without a view: the open set, the id pair per item,
// the roving tab stop and the movement model.

const items = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
  { value: "three", label: "Three" },
];

type Instance = ReturnType<typeof accordionPrimitive>;

const trigger = (accordion: Instance, index: number) => accordion.part("trigger", index);
const panel = (accordion: Instance, index: number) => accordion.part("panel", index);
const tabindexes = (accordion: Instance): unknown[] =>
  items.map((_, index) => trigger(accordion, index)?.attrs["tabindex"]);

const press = (element: { on: Record<string, (event: Event) => void> }, name: string): boolean => {
  const event = new KeyboardEvent("keydown", { key: name, cancelable: true });
  element.on["keydown"]?.(event);
  return event.defaultPrevented;
};

describe("accordion primitive rendering", () => {
  it("renders one closed trigger per item and no panels", () => {
    const accordion = accordionPrimitive({ items });
    const root = accordion.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-slot"]).toBe("accordion");
    expect(root?.attrs["data-part"]).toBe("accordion");
    expect(root?.attrs["data-orientation"]).toBe("vertical");
    expect(root?.attrs["data-type"]).toBe("single");
    expect(root?.attrs["data-disabled"]).toBeUndefined();

    for (let index = 0; index < items.length; index += 1) {
      const part = trigger(accordion, index);
      expect(part?.tag).toBe("button");
      expect(part?.attrs["type"]).toBe("button");
      expect(part?.attrs["data-slot"]).toBe("accordion-trigger");
      expect(part?.attrs["data-part"]).toBe("trigger");
      expect(part?.attrs["aria-expanded"]).toBe("false");
      expect(part?.attrs["data-state"]).toBe("closed");
      expect(part?.attrs["aria-disabled"]).toBeUndefined();
      expect(panel(accordion, index)).toBeUndefined();
    }
    accordion.dispose();
  });

  it("wraps each trigger in a heading from headingLevel", () => {
    const accordion = accordionPrimitive({ items });
    expect(accordion.part("header", 0)?.tag).toBe("h3");
    expect(accordion.part("header", 0)?.attrs["data-slot"]).toBe("accordion-header");
    accordion.dispose();

    const second = accordionPrimitive({ items, headingLevel: 2 });
    expect(second.part("header", 0)?.tag).toBe("h2");
    second.dispose();

    const low = accordionPrimitive({ items, headingLevel: 0 });
    expect(low.part("header", 0)?.tag).toBe("h1");
    low.dispose();

    const high = accordionPrimitive({ items, headingLevel: 99 });
    expect(high.part("header", 0)?.tag).toBe("h6");
    high.dispose();
  });

  it("wires the trigger and panel ids from the id prop", () => {
    const accordion = accordionPrimitive({ id: "acc", items, defaultValue: ["one"] });
    expect(trigger(accordion, 0)?.attrs["id"]).toBe("acc-trigger-one");
    expect(trigger(accordion, 0)?.attrs["aria-controls"]).toBe("acc-panel-one");
    const region = panel(accordion, 0);
    expect(region?.attrs["id"]).toBe("acc-panel-one");
    expect(region?.attrs["role"]).toBe("region");
    expect(region?.attrs["aria-labelledby"]).toBe("acc-trigger-one");
    accordion.dispose();
  });

  it("gives each instance its own ids when none is passed, or from a seed", () => {
    const a = accordionPrimitive({ items });
    const b = accordionPrimitive({ items });
    const first = trigger(a, 0)?.attrs["id"];
    const second = trigger(b, 0)?.attrs["id"];
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
    expect(String(first).endsWith("-trigger-one")).toBe(true);
    a.dispose();
    b.dispose();

    const seeded = accordionPrimitive({ items, idSeed: "r1" });
    expect(trigger(seeded, 0)?.attrs["id"]).toBe("bevelo-accordion-r1-trigger-one");
    seeded.dispose();
  });

  it("renders the content of an open panel in the part's state", () => {
    const withBody = [
      { value: "one", label: "One", content: ["Body"] },
    ];
    const accordion = accordionPrimitive({ items: withBody, defaultValue: ["one"] });
    const region = panel(accordion, 0);
    expect(region?.attrs["data-slot"]).toBe("accordion-panel");
    expect(region?.attrs["data-part"]).toBe("panel");
    expect(region?.state["content"]).toEqual(["Body"]);
    expect(trigger(accordion, 0)?.state["label"]).toBe("One");
    accordion.dispose();
  });

  it("keeps closed panels mounted and hidden when keepMounted is set", () => {
    const accordion = accordionPrimitive({ items, keepMounted: true });
    for (let index = 0; index < items.length; index += 1) {
      const region = panel(accordion, index);
      expect(region).not.toBeUndefined();
      expect(region?.attrs["hidden"]).toBe(true);
      expect(region?.attrs["data-state"]).toBe("closed");
      // The panel exists, so the reference is not dangling.
      expect(String(trigger(accordion, index)?.attrs["aria-controls"])).toContain(
        "-panel-" + items[index]!.value,
      );
    }
    accordion.dispose();
  });
});

describe("accordion primitive open set", () => {
  it("opens the defaultValue panels", () => {
    const accordion = accordionPrimitive({ items, defaultValue: ["two"] });
    expect(trigger(accordion, 1)?.attrs["aria-expanded"]).toBe("true");
    expect(trigger(accordion, 1)?.attrs["data-state"]).toBe("open");
    expect(panel(accordion, 1)).not.toBeUndefined();
    expect(panel(accordion, 0)).toBeUndefined();
    accordion.dispose();
  });

  it("closes the previous item when a single accordion opens another", () => {
    const accordion = accordionPrimitive({ items, defaultValue: ["one"] });
    trigger(accordion, 1)?.on["click"]?.(new Event("click"));
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("false");
    expect(trigger(accordion, 1)?.attrs["aria-expanded"]).toBe("true");
    expect(accordion.api.openValues()).toEqual(["two"]);
    accordion.dispose();
  });

  it("keeps several items open in multiple mode", () => {
    const accordion = accordionPrimitive({ items, type: "multiple" });
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    trigger(accordion, 2)?.on["click"]?.(new Event("click"));
    expect(accordion.api.openValues()).toEqual(["one", "three"]);
    accordion.dispose();
  });

  it("refuses to close the last open item when collapsible is false", () => {
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({
      items,
      defaultValue: ["one"],
      collapsible: false,
      onValueChange,
    });
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("true");
    expect(onValueChange).not.toHaveBeenCalled();
    // It still opens another item: refusing to close is not refusing to move.
    trigger(accordion, 1)?.on["click"]?.(new Event("click"));
    expect(accordion.api.openValues()).toEqual(["two"]);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    accordion.dispose();
  });

  it("shows only the first value when single mode is given several", () => {
    const accordion = accordionPrimitive({ items, value: ["one", "three"], type: "single" });
    expect(accordion.api.openValues()).toEqual(["one"]);
    expect(panel(accordion, 0)).not.toBeUndefined();
    expect(panel(accordion, 2)).toBeUndefined();
    accordion.dispose();
  });

  it("reports the next open set once per press", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({
      items,
      type: "multiple",
      onChange,
      onValueChange,
    });
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["one"]);
    // The canonical name wins when both are passed, and both option names then
    // hold the same callback: the gesture is one call under either name.
    expect(accordion.options().onValueChange).toBe(onChange);
    expect(onValueChange).not.toHaveBeenCalled();
    trigger(accordion, 1)?.on["click"]?.(new Event("click"));
    expect(onChange).toHaveBeenLastCalledWith(["one", "two"]);
    accordion.dispose();
  });

  it("reports through the older onValueChange name alone", () => {
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({ items, onValueChange });
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    expect(onValueChange).toHaveBeenCalledWith(["one"]);
    accordion.dispose();
  });
});

describe("accordion primitive controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({
      items,
      value: [],
      type: "multiple",
      onValueChange,
    });
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    expect(onValueChange).toHaveBeenCalledWith(["one"]);
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("false");
    expect(panel(accordion, 0)).toBeUndefined();
    accordion.dispose();
  });

  it("follows the host value through update", () => {
    const accordion = accordionPrimitive({ items, value: ["one"], type: "multiple" });
    expect(panel(accordion, 0)).not.toBeUndefined();
    accordion.update({ value: ["two"] });
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("false");
    expect(trigger(accordion, 1)?.attrs["aria-expanded"]).toBe("true");
    accordion.dispose();
  });
});

describe("accordion primitive keyboard", () => {
  it("puts exactly one trigger in the tab order and prefers an open item", () => {
    const accordion = accordionPrimitive({ items, defaultValue: ["two"] });
    expect(tabindexes(accordion)).toEqual([-1, 0, -1]);
    expect(accordion.api.focusValue()).toBe("two");
    accordion.dispose();

    const closed = accordionPrimitive({ items });
    expect(tabindexes(closed)).toEqual([0, -1, -1]);
    closed.dispose();
  });

  it("moves the tab stop with the arrows, Home and End", () => {
    const accordion = accordionPrimitive({ items });
    expect(press(trigger(accordion, 0)!, "ArrowDown")).toBe(true);
    expect(accordion.api.focusValue()).toBe("two");
    expect(tabindexes(accordion)).toEqual([-1, 0, -1]);
    expect(press(trigger(accordion, 1)!, "ArrowUp")).toBe(true);
    expect(accordion.api.focusValue()).toBe("one");
    expect(press(trigger(accordion, 0)!, "End")).toBe(true);
    expect(accordion.api.focusValue()).toBe("three");
    expect(press(trigger(accordion, 2)!, "Home")).toBe(true);
    expect(accordion.api.focusValue()).toBe("one");
    accordion.dispose();
  });

  it("clamps at the ends without claiming the key", () => {
    const accordion = accordionPrimitive({ items });
    // Nothing before the first trigger: no movement and no preventDefault, so
    // the adapter does not move focus either.
    expect(press(trigger(accordion, 0)!, "ArrowUp")).toBe(false);
    expect(accordion.api.focusValue()).toBe("one");
    press(trigger(accordion, 0)!, "End");
    expect(press(trigger(accordion, 2)!, "ArrowDown")).toBe(false);
    expect(accordion.api.focusValue()).toBe("three");
    accordion.dispose();
  });

  it("toggles on Enter and Space, claiming the key from the native button", () => {
    const accordion = accordionPrimitive({ items });
    expect(press(trigger(accordion, 0)!, "Enter")).toBe(true);
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("true");
    expect(press(trigger(accordion, 0)!, " ")).toBe(true);
    expect(trigger(accordion, 0)?.attrs["aria-expanded"]).toBe("false");
    accordion.dispose();
  });

  it("skips a disabled item when moving and cannot open it", () => {
    const onValueChange = vi.fn();
    const withDisabled = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const accordion = accordionPrimitive({ items: withDisabled, onValueChange });
    press(trigger(accordion, 0)!, "ArrowDown");
    expect(accordion.api.focusValue()).toBe("three");
    expect(trigger(accordion, 1)?.attrs["aria-disabled"]).toBe("true");
    expect(trigger(accordion, 1)?.attrs["data-disabled"]).toBe("");
    // It is not reachable with the arrows, so it is not a tab stop either.
    expect(trigger(accordion, 1)?.attrs["tabindex"]).toBe(-1);
    trigger(accordion, 1)?.on["click"]?.(new Event("click"));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panel(accordion, 1)).toBeUndefined();
    accordion.dispose();
  });
});

describe("accordion primitive disabled", () => {
  it("refuses every press and leaves no tab stop", () => {
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({ items, disabled: true, onValueChange });
    expect(accordion.part("root")?.attrs["data-disabled"]).toBe("");
    expect(tabindexes(accordion)).toEqual([-1, -1, -1]);
    expect(accordion.api.focusValue()).toBe("");
    for (let index = 0; index < items.length; index += 1) {
      expect(trigger(accordion, index)?.attrs["aria-disabled"]).toBe("true");
    }
    trigger(accordion, 0)?.on["click"]?.(new Event("click"));
    expect(press(trigger(accordion, 0)!, "Enter")).toBe(false);
    expect(press(trigger(accordion, 0)!, "ArrowDown")).toBe(false);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(accordion.api.openValues()).toEqual([]);
    accordion.dispose();
  });
});

describe("accordion primitive api", () => {
  it("reports and toggles through the api", () => {
    const onValueChange = vi.fn();
    const accordion = accordionPrimitive({ items, type: "multiple", onValueChange });
    accordion.api.toggle("one");
    expect(accordion.api.openValues()).toEqual(["one"]);
    expect(accordion.api.isOpen("one")).toBe(true);
    accordion.api.toggle("one");
    expect(accordion.api.openValues()).toEqual([]);
    // A value that is not an item is not an item to open.
    accordion.api.toggle("missing");
    expect(onValueChange).toHaveBeenCalledTimes(2);
    accordion.dispose();
  });

  it("moves the tab stop through the api's movement model", () => {
    const accordion = accordionPrimitive({ items });
    // Nothing focused and nothing open: the first enabled item is the tab stop.
    expect(accordion.api.focusValue()).toBe("one");
    accordion.api.stepFocus(1);
    expect(accordion.api.focusValue()).toBe("two");
    accordion.api.stepFocus(-1);
    expect(accordion.api.focusValue()).toBe("one");
    accordion.api.edgeFocus("last");
    expect(accordion.api.focusValue()).toBe("three");
    accordion.api.stepFocus(1);
    expect(accordion.api.focusValue()).toBe("three");
    accordion.dispose();
  });
});
