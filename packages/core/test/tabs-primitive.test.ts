// The tabs primitive: the selection, the roving tab stop, the movement model and
// the ids, with no DOM. The adapters (React's ./tabs, Solid's ./tabs) place the
// parts on host elements and move focus; this file proves the decisions those
// adapters render.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { tabsPrimitive } from "../src/primitives/tabs";
import type {
  PrimitiveTabsItem,
  PrimitiveTabsOptions,
  PrimitiveTabsState,
} from "../src/primitives/tabs";

afterEach(() => {
  document.body.innerHTML = "";
});

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One", content: ["First"] },
  { value: "two", label: "Two", content: ["Second"] },
  { value: "three", label: "Three", content: ["Third"] },
];

function mount(options: PrimitiveTabsOptions = {}) {
  return tabsPrimitive({ items, ...options });
}

const state = (instance: ReturnType<typeof mount>): PrimitiveTabsState => instance.get();

const tab = (instance: ReturnType<typeof mount>, value: string) => {
  const index = items.findIndex((item) => item.value === value);
  return instance.part("tab", { index });
};

const panel = (instance: ReturnType<typeof mount>, value: string) => {
  const index = items.findIndex((item) => item.value === value);
  return instance.part("panel", { index });
};

/** Presses a key on the tab at `value`. */
function press(
  instance: ReturnType<typeof mount>,
  value: string,
  key: string,
): KeyboardEvent {
  const index = items.findIndex((item) => item.value === value);
  const part = instance.part("tab", { index });
  const event = new KeyboardEvent("keydown", { key, bubbles: false, cancelable: true });
  part?.on.keydown?.(event);
  return event;
}

describe("tabs primitive: selection", () => {
  it("selects the first enabled tab when nothing is selected", () => {
    const instance = mount();
    expect(instance.api.selectedValue()).toBe("one");
    expect(tab(instance, "one")?.attrs["aria-selected"]).toBe("true");
    expect(tab(instance, "one")?.attrs["tabindex"]).toBe(0);
    expect(tab(instance, "two")?.attrs["aria-selected"]).toBe("false");
    expect(tab(instance, "two")?.attrs["tabindex"]).toBe(-1);
    expect(state(instance).direction).toBe("none");
    expect(instance.part("root")?.attrs["data-orientation"]).toBe("horizontal");
  });

  it("falls back to the first enabled tab when the uncontrolled value names nothing", () => {
    const instance = mount({ defaultValue: "missing" });
    expect(instance.api.selectedValue()).toBe("one");
  });

  it("leaves a controlled tablist unselected when the host value names nothing", () => {
    const instance = mount({ value: "missing" });
    expect(instance.api.selectedValue()).toBeUndefined();
    for (const item of items) {
      expect(tab(instance, item.value)?.attrs["aria-selected"]).toBe("false");
    }
    // The tablist still has a way in.
    expect(tab(instance, "one")?.attrs["tabindex"]).toBe(0);
  });

  it("selects through the api and reports once under either name", () => {
    const onChange = vi.fn();
    const instance = mount({ onChange });
    instance.api.select("two");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("two");
    expect(instance.api.selectedValue()).toBe("two");
    expect(state(instance).direction).toBe("right");
    expect(instance.part("root")?.attrs["data-activation-direction"]).toBe("right");
    // A press on the selected tab is a no-op report.
    instance.api.select("two");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not report a click on the already selected tab but keeps it as the tab stop", () => {
    const onChange = vi.fn();
    const instance = mount({ onChange, defaultValue: "one" });
    instance.api.select("one");
    expect(onChange).not.toHaveBeenCalled();
    expect(state(instance).focused).toBe("one");
  });

  it("refuses a disabled tab and a disabled tablist", () => {
    const onChange = vi.fn();
    const disabledItem: PrimitiveTabsItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const withDisabled = tabsPrimitive({ items: disabledItem, onChange });
    withDisabled.part("tab", { index: 1 })?.on.click?.(new MouseEvent("click"));
    expect(onChange).not.toHaveBeenCalled();
    expect(withDisabled.get().focused).toBe("");
    expect(withDisabled.part("tab", { index: 1 })?.attrs["aria-disabled"]).toBe("true");
    expect(withDisabled.part("tab", { index: 1 })?.attrs["data-disabled"]).toBe("");

    const whole = tabsPrimitive({ items, disabled: true, onChange });
    whole.api.select("two");
    expect(onChange).not.toHaveBeenCalled();
    expect(whole.api.selectedValue()).toBe("one");
    expect(whole.part("root")?.attrs["data-disabled"]).toBe("");
    for (const item of items) {
      expect(tab(whole, item.value)?.attrs["aria-disabled"]).toBe("true");
      expect(tab(whole, item.value)?.attrs["tabindex"]).toBe(-1);
    }
  });

  it("renders a host value and reports a press without applying it", () => {
    const onChange = vi.fn();
    const instance = mount({ value: "one", onChange });
    instance.api.select("two");
    expect(onChange).toHaveBeenCalledWith("two");
    expect(instance.api.selectedValue()).toBe("one");
    instance.update({ items, value: "two", onChange });
    expect(instance.api.selectedValue()).toBe("two");
    expect(state(instance).direction).toBe("right");
  });
});

describe("tabs primitive: keyboard", () => {
  it("moves the tab stop and selects in automatic mode", () => {
    const onChange = vi.fn();
    const instance = mount({ onChange });
    const event = press(instance, "one", "ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(state(instance).focused).toBe("two");
    expect(instance.api.focusValue()).toBe("two");
    expect(instance.api.selectedValue()).toBe("two");
    expect(onChange).toHaveBeenLastCalledWith("two");
    expect(tab(instance, "two")?.attrs["tabindex"]).toBe(0);
    expect(tab(instance, "one")?.attrs["tabindex"]).toBe(-1);
  });

  it("wraps from the last tab to the first and back", () => {
    const instance = mount({ defaultValue: "three" });
    press(instance, "three", "ArrowRight");
    expect(instance.api.selectedValue()).toBe("one");
    press(instance, "one", "ArrowLeft");
    expect(instance.api.selectedValue()).toBe("three");
  });

  it("moves only the tab stop in manual mode, and activates on Enter and Space", () => {
    const onChange = vi.fn();
    const instance = mount({ activationMode: "manual", onChange });
    press(instance, "one", "ArrowRight");
    expect(onChange).not.toHaveBeenCalled();
    expect(instance.api.selectedValue()).toBe("one");
    expect(instance.api.focusValue()).toBe("two");

    press(instance, "two", "Enter");
    expect(onChange).toHaveBeenLastCalledWith("two");
    expect(instance.api.selectedValue()).toBe("two");

    press(instance, "three", " ");
    expect(instance.api.selectedValue()).toBe("three");
  });

  it("goes to the ends with Home and End", () => {
    const instance = mount();
    press(instance, "one", "End");
    expect(instance.api.selectedValue()).toBe("three");
    press(instance, "three", "Home");
    expect(instance.api.selectedValue()).toBe("one");
  });

  it("uses Up/Down when vertical and ignores the horizontal arrows", () => {
    const instance = mount({ orientation: "vertical" });
    expect(instance.part("list")?.attrs["aria-orientation"]).toBe("vertical");
    expect(press(instance, "one", "ArrowRight").defaultPrevented).toBe(false);
    expect(press(instance, "one", "ArrowDown").defaultPrevented).toBe(true);
    expect(instance.api.selectedValue()).toBe("two");
  });

  it("uses the adapter-provided reading direction for a horizontal tablist", () => {
    const instance = mount({ directionForKey: () => "rtl" });
    // In RTL the DOM order runs right-to-left, so ArrowLeft is "next" and the
    // tab it reaches lies to the left of the one it started from.
    press(instance, "one", "ArrowLeft");
    expect(instance.api.selectedValue()).toBe("two");
    expect(state(instance).direction).toBe("left");
    press(instance, "two", "ArrowRight");
    expect(instance.api.selectedValue()).toBe("one");
    expect(state(instance).direction).toBe("right");
  });

  it("skips a disabled tab when moving", () => {
    const disabledItem: PrimitiveTabsItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const instance = tabsPrimitive({ items: disabledItem });
    press(instance, "one", "ArrowRight");
    expect(instance.api.selectedValue()).toBe("three");
  });
});

describe("tabs primitive: parts, ids and panels", () => {
  it("derives every id from the id prefix", () => {
    const instance = mount({ id: "t" });
    expect(tab(instance, "one")?.attrs["id"]).toBe("t-tab-one");
    expect(tab(instance, "one")?.attrs["aria-controls"]).toBe("t-panel-one");
    expect(panel(instance, "one")?.attrs["id"]).toBe("t-panel-one");
    expect(panel(instance, "one")?.attrs["aria-labelledby"]).toBe("t-tab-one");
  });

  it("uses the adapter's id seed for a generated prefix", () => {
    const instance = mount({ idSeed: "R3" });
    expect(tab(instance, "one")?.attrs["id"]).toBe("bevelo-tabs-R3-tab-one");
  });

  it("generates a unique prefix per instance", () => {
    const a = mount();
    const b = mount();
    expect(tab(a, "one")?.attrs["id"]).not.toBe(tab(b, "one")?.attrs["id"]);
  });

  it("mounts every panel by default and hides the inactive ones", () => {
    const instance = mount();
    for (const item of items) {
      const part = panel(instance, item.value);
      expect(part).toBeDefined();
      expect(part?.attrs["hidden"]).toBe(item.value === "one" ? undefined : true);
      expect(tab(instance, item.value)?.attrs["aria-controls"]).toBe(part?.attrs["id"]);
    }
    expect(panel(instance, "one")?.attrs["role"]).toBe("tabpanel");
    expect(panel(instance, "one")?.attrs["tabindex"]).toBe(0);
  });

  it("omits the inactive panels and their references when mountAllPanels is off", () => {
    const instance = mount({ mountAllPanels: false });
    expect(panel(instance, "one")).toBeDefined();
    expect(panel(instance, "two")).toBeUndefined();
    expect(tab(instance, "two")?.attrs["aria-controls"]).toBeUndefined();
    expect(tab(instance, "one")?.attrs["aria-controls"]).toBe(instance.api.panelId("one"));

    instance.api.select("two");
    expect(panel(instance, "one")).toBeUndefined();
    expect(panel(instance, "two")).toBeDefined();
    expect(tab(instance, "two")?.attrs["aria-controls"]).toBe(instance.api.panelId("two"));
  });

  it("keeps an item's panel mounted, hidden, while mountAllPanels is off", () => {
    const instance = mount({
      mountAllPanels: false,
      items: items.map((item) => (item.value === "two" ? { ...item, keepMounted: true } : item)),
    });
    expect(panel(instance, "one")).toBeDefined();
    expect(panel(instance, "two")?.attrs["hidden"]).toBe(true);
    expect(panel(instance, "three")).toBeUndefined();
    expect(tab(instance, "two")?.attrs["aria-controls"]).toBe(instance.api.panelId("two"));
    expect(tab(instance, "three")?.attrs["aria-controls"]).toBeUndefined();
  });

  it("publishes the indicator only when the host opts in", () => {
    expect(mount().part("indicator")).toBeUndefined();
    const withIndicator = mount({ indicator: true, defaultValue: "two" });
    const indicator = withIndicator.part("indicator");
    expect(indicator?.attrs["data-part"]).toBe("indicator");
    expect(indicator?.attrs["role"]).toBe("presentation");
    expect(indicator?.state).toMatchObject({ selected: "two", direction: "none" });
  });

  it("publishes a tab's icon only when the item has one", () => {
    const withIcon = tabsPrimitive({
      items: [
        { value: "one", label: "One", icon: [{ tag: "svg" }] },
        { value: "two", label: "Two" },
      ],
    });
    const icon = withIcon.part("icon", { index: 0 });
    expect(icon?.attrs["data-part"]).toBe("icon");
    expect(icon?.attrs["aria-hidden"]).toBe("true");
    expect(withIcon.part("icon", { index: 1 })).toBeUndefined();
    expect(tab(withIcon, "one")?.attrs["data-slot"]).toBe("tabs-tab");
  });

  it("exposes the row state a render function reads, addressed by index", () => {
    const instance = mount({ defaultValue: "two", disabled: false });
    const part = tab(instance, "two");
    expect(part?.index).toBe(1);
    expect(part?.state).toMatchObject({
      value: "two",
      label: "Two",
      selected: true,
      state: "active",
      tabStop: true,
      disabled: false,
    });
    expect(panel(instance, "two")?.state).toMatchObject({
      value: "two",
      selected: true,
      content: ["Second"],
    });
  });

  it("names the tablist from the label option and only writes aria-orientation when vertical", () => {
    expect(mount({ label: "Sections" }).part("list")?.attrs["aria-label"]).toBe("Sections");
    expect(mount().part("list")?.attrs["aria-label"]).toBeUndefined();
    expect(mount().part("list")?.attrs["aria-orientation"]).toBeUndefined();
    expect(mount({ orientation: "vertical" }).part("list")?.attrs["aria-orientation"]).toBe(
      "vertical",
    );
  });
});
