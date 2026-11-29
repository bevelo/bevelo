// The attached-tabs primitive: the pure decisions the attach layer needs — the
// selection the markup reports, the tab stop, the movement steps, the ids and
// the attribute table — with no DOM. The bind layer writes these onto host
// markup; this file proves the values it would write.

import { describe, expect, it, vi } from "vite-plus/test";
import { attachedTabsPrimitive } from "../src/primitives/attached-tabs";
import type {
  PrimitiveAttachedTabsItem,
  PrimitiveAttachedTabsOptions,
} from "../src/primitives/attached-tabs";

/** The item list a bridge reads from the host markup: three tabs, one panel each. */
const items: PrimitiveAttachedTabsItem[] = [
  { value: "one", selected: true, panel: {} },
  { value: "two", panel: { id: "host-panel-two" } },
  { value: "three", panel: {} },
];

function mount(options: PrimitiveAttachedTabsOptions = {}) {
  return attachedTabsPrimitive({ items, ...options });
}

const tab = (instance: ReturnType<typeof mount>, index: number) =>
  instance.part("tab", { index });
const panel = (instance: ReturnType<typeof mount>, index: number) =>
  instance.part("panel", { index });

describe("attached-tabs primitive: selection", () => {
  it("takes the selection the markup reports", () => {
    const instance = mount();
    expect(instance.api.selectedValue()).toBe("one");
    expect(tab(instance, 0)?.attrs["aria-selected"]).toBe("true");
    expect(tab(instance, 1)?.attrs["aria-selected"]).toBe("false");
    expect(tab(instance, 0)?.attrs["data-state"]).toBe("active");
    expect(tab(instance, 1)?.attrs["data-state"]).toBe("inactive");
  });

  it("falls back to defaultValue, then the first enabled tab", () => {
    const unmarked: PrimitiveAttachedTabsItem[] = [
      { value: "one", panel: {} },
      { value: "two", panel: {} },
    ];
    expect(attachedTabsPrimitive({ items: unmarked, defaultValue: "two" }).api.selectedValue()).toBe(
      "two",
    );
    expect(attachedTabsPrimitive({ items: unmarked }).api.selectedValue()).toBe("one");
    expect(
      attachedTabsPrimitive({
        items: [{ value: "one", disabled: true }, { value: "two" }],
      }).api.selectedValue(),
    ).toBe("two");
  });

  it("lets a controlled value win and selects nothing when it names nothing", () => {
    const instance = mount({ value: "three" });
    expect(instance.api.selectedValue()).toBe("three");
    const missing = mount({ value: "missing" });
    expect(missing.api.selectedValue()).toBeUndefined();
  });

  it("reports a selection once and ignores unknown or disabled values", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({ onChange, onValueChange });
    instance.api.select("two");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("two");
    // Both names passed: the canonical one wins and the gesture is one call.
    expect(onValueChange).not.toHaveBeenCalled();
    // Already selected: a press is not a report.
    instance.api.select("one");
    expect(onChange).toHaveBeenCalledTimes(1);
    instance.api.select("missing");
    expect(onChange).toHaveBeenCalledTimes(1);

    const disabled = attachedTabsPrimitive({
      items: [
        { value: "one", selected: true },
        { value: "two", disabled: true },
      ],
      onChange,
    });
    disabled.api.select("two");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(disabled.api.selectedValue()).toBe("one");
  });

  it("folds the older onChange name", () => {
    const onValueChange = vi.fn();
    mount({ onValueChange }).api.select("two");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("two");
  });

  it("takes the new selection from the markup the bridge writes", () => {
    const instance = mount();
    instance.api.select("two");
    // The primitive reports; the DOM still says "one" until the bridge writes
    // the marker and refreshes the list, which is the attach layer's contract.
    expect(instance.api.selectedValue()).toBe("one");
    instance.update({
      items: [
        { value: "one", panel: {} },
        { value: "two", selected: true, panel: { id: "host-panel-two" } },
        { value: "three", panel: {} },
      ],
    });
    expect(instance.api.selectedValue()).toBe("two");
    expect(tab(instance, 1)?.attrs["aria-selected"]).toBe("true");
  });
});

describe("attached-tabs primitive: tab stop", () => {
  it("prefers the last focused tab, then the selection, then the first enabled", () => {
    const instance = mount();
    expect(instance.api.focusValue()).toBe("one");
    instance.api.setFocus("three");
    expect(instance.api.focusValue()).toBe("three");
    expect(tab(instance, 2)?.attrs["tabindex"]).toBe("0");
    expect(tab(instance, 0)?.attrs["tabindex"]).toBe("-1");

    const noFocus = mount({ value: "three" });
    expect(noFocus.api.focusValue()).toBe("three");

    const allDisabled = attachedTabsPrimitive({
      items: [
        { value: "one", disabled: true },
        { value: "two", disabled: true },
      ],
    });
    expect(allDisabled.api.focusValue()).toBe("");
    expect(tab(allDisabled, 0)?.attrs["tabindex"]).toBe("-1");
  });

  it("steps with wrap, skipping disabled tabs", () => {
    const instance = attachedTabsPrimitive({
      items: [
        { value: "one", selected: true, panel: {} },
        { value: "two", disabled: true },
        { value: "three", panel: {} },
      ],
    });
    instance.api.stepFocus(1);
    expect(instance.api.focusValue()).toBe("three");
    instance.api.stepFocus(1);
    expect(instance.api.focusValue()).toBe("one");
    instance.api.stepFocus(-1);
    expect(instance.api.focusValue()).toBe("three");
    instance.api.edgeFocus("first");
    expect(instance.api.focusValue()).toBe("one");
    instance.api.edgeFocus("last");
    expect(instance.api.focusValue()).toBe("three");
  });

  it("refuses to focus a disabled or unknown tab", () => {
    const instance = attachedTabsPrimitive({
      items: [{ value: "one", selected: true }, { value: "two", disabled: true }],
    });
    instance.api.setFocus("two");
    instance.api.setFocus("missing");
    expect(instance.api.focusValue()).toBe("one");
  });
});

describe("attached-tabs primitive: attributes and ids", () => {
  it("generates index-based ids and wires each tab to its panel", () => {
    const instance = mount({ id: "tabs" });
    expect(tab(instance, 0)?.attrs["id"]).toBe("tabs-tab-0");
    expect(tab(instance, 0)?.attrs["aria-controls"]).toBe("tabs-panel-0");
    expect(panel(instance, 0)?.attrs["id"]).toBe("tabs-panel-0");
    expect(panel(instance, 0)?.attrs["aria-labelledby"]).toBe("tabs-tab-0");
    expect(tab(instance, 2)?.attrs["id"]).toBe("tabs-tab-2");
  });

  it("keeps a host id and uses it in the wiring", () => {
    const instance = mount({
      id: "tabs",
      items: [
        { value: "one", id: "host-tab", selected: true, panel: { id: "host-panel" } },
        { value: "two", panel: {} },
      ],
    });
    // Absent, not undefined: the bridge must not remove the host's own id.
    expect("id" in (tab(instance, 0)?.attrs ?? {})).toBe(false);
    expect("id" in (panel(instance, 0)?.attrs ?? {})).toBe(false);
    expect(tab(instance, 0)?.attrs["aria-controls"]).toBe("host-panel");
    expect(panel(instance, 0)?.attrs["aria-labelledby"]).toBe("host-tab");
    expect(instance.api.tabId(0)).toBe("host-tab");
    expect(instance.api.panelId(0)).toBe("host-panel");
    // An unclaimed panel keeps its generated id.
    expect(tab(instance, 1)?.attrs["aria-controls"]).toBe("tabs-panel-1");
  });

  it("omits the panel part and the controls reference when the host wrote no panel", () => {
    const instance = attachedTabsPrimitive({
      items: [{ value: "one", selected: true }, { value: "two", panel: {} }],
    });
    expect(panel(instance, 0)).toBeUndefined();
    expect(tab(instance, 0)?.attrs["aria-controls"]).toBeUndefined();
    expect(tab(instance, 1)?.attrs["aria-controls"]).toBeDefined();
  });

  it("hides every panel but the selected one and reports its state", () => {
    const instance = mount();
    expect(panel(instance, 0)?.attrs["hidden"]).toBeUndefined();
    expect(panel(instance, 0)?.attrs["data-state"]).toBe("active");
    expect(panel(instance, 1)?.attrs["hidden"]).toBe("");
    expect(panel(instance, 1)?.attrs["data-state"]).toBe("inactive");
    expect(panel(instance, 0)?.attrs["role"]).toBe("tabpanel");
  });

  it("marks disabled tabs and writes the orientation on the list", () => {
    const instance = attachedTabsPrimitive({
      items: [
        { value: "one", selected: true },
        { value: "two", disabled: true },
      ],
    });
    expect(tab(instance, 1)?.attrs["aria-disabled"]).toBe("true");
    expect(tab(instance, 0)?.attrs["aria-disabled"]).toBeUndefined();
    expect(instance.part("list")?.attrs["role"]).toBe("tablist");
    expect(instance.part("list")?.attrs["aria-orientation"]).toBe("horizontal");
    expect(
      attachedTabsPrimitive({ orientation: "vertical" }).part("list")?.attrs["aria-orientation"],
    ).toBe("vertical");
  });

  it("generates a unique prefix per instance, and a seeded one when given", () => {
    expect(tab(mount(), 0)?.attrs["id"]).not.toBe(tab(mount(), 0)?.attrs["id"]);
    expect(tab(mount({ idSeed: "R4" }), 0)?.attrs["id"]).toBe(
      "ui-kit-attached-tabs-R4-tab-0",
    );
  });

  it("exposes the row state an attribute writer reads", () => {
    const instance = mount();
    expect(tab(instance, 1)?.state).toMatchObject({
      value: "two",
      index: 1,
      disabled: false,
      selected: false,
      state: "inactive",
    });
    expect(panel(instance, 1)?.state).toMatchObject({
      value: "two",
      index: 1,
      selected: false,
    });
  });
});
