import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { tabs } from "../src/components/tabs";
import type { TabItem } from "../src/components/tabs";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof tabs>[0] = {}) {
  const instance = tabs(options);
  document.body.append(instance.element);
  return instance;
}

const items: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three" },
];

const tablistOf = (root: Element): HTMLElement =>
  root.querySelector<HTMLElement>('[role="tablist"]') as HTMLElement;
const tabElements = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="tab"]'),
];
const panelElements = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="tabpanel"]'),
];
const tabOf = (root: Element, value: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[role="tab"][data-value="' + value + '"]');
const panelOf = (root: Element, value: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[id$="-panel-' + value + '"]');
const tabbable = (root: Element): HTMLElement[] =>
  tabElements(root).filter((element) => element.getAttribute("tabindex") === "0");
const selectedValues = (root: Element): (string | null)[] =>
  tabElements(root)
    .filter((element) => element.getAttribute("aria-selected") === "true")
    .map((element) => element.getAttribute("data-value"));

const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("tabs rendering", () => {
  it("renders a tablist and one tab per item, with the first enabled tab selected", () => {
    const instance = mount({ items, id: "t" });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    const tablist = tablistOf(root);
    expect(tablist.getAttribute("role")).toBe("tablist");
    expect(tablist.getAttribute("aria-orientation")).toBe("horizontal");
    expect(tabElements(root)).toHaveLength(3);
    expect(selectedValues(root)).toEqual(["one"]);
    expect(tabOf(root, "one")?.getAttribute("aria-selected")).toBe("true");
    expect(tabOf(root, "two")?.getAttribute("aria-selected")).toBe("false");
    expect(tabOf(root, "one")?.id).toBe("t-tab-one");
    expect(tabOf(root, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
  });

  it("renders the selected panel with the tabpanel contract and its content", () => {
    const instance = mount({ items, id: "t" });
    const panel = panelOf(instance.element, "one");
    expect(panel?.getAttribute("role")).toBe("tabpanel");
    expect(panel?.getAttribute("aria-labelledby")).toBe("t-tab-one");
    expect(panel?.getAttribute("tabindex")).toBe("0");
    expect(panel?.getAttribute("data-state")).toBe("active");
    expect(panel?.textContent).toBe("First");
  });

  it("mounts every panel by default, hiding the inactive ones", () => {
    const instance = mount({ items });
    expect(panelElements(instance.element)).toHaveLength(3);
    expect(panelOf(instance.element, "two")?.hidden).toBe(true);
    expect(panelOf(instance.element, "one")?.hidden).toBe(false);
    // Every tab's aria-controls resolves, which is the reason for the default.
    for (const value of ["one", "two", "three"]) {
      const controls = tabOf(instance.element, value)?.getAttribute("aria-controls");
      expect(panelOf(instance.element, value)?.id).toBe(controls);
    }
  });

  it("unmounts the inactive panels when mountAllPanels is off, and drops their reference", () => {
    const instance = mount({ items, mountAllPanels: false });
    expect(panelElements(instance.element)).toHaveLength(1);
    expect(panelOf(instance.element, "one")?.hidden).toBe(false);
    // A tab whose panel is not mounted must not point at it.
    expect(tabOf(instance.element, "two")?.hasAttribute("aria-controls")).toBe(false);
    expect(tabOf(instance.element, "one")?.getAttribute("aria-controls")).toBe(
      panelOf(instance.element, "one")?.id,
    );
  });

  it("names the tablist from the label prop", () => {
    expect(tablistOf(mount({ items, label: "Sections" }).element).getAttribute("aria-label")).toBe(
      "Sections",
    );
    expect(tablistOf(mount({ items }).element).hasAttribute("aria-label")).toBe(false);
  });

  it("gives each instance a unique id when the host passes none", () => {
    const first = tabOf(mount({ items }).element, "one")?.id;
    const second = tabOf(mount({ items }).element, "one")?.id;
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
    expect(first?.endsWith("-tab-one")).toBe(true);
  });

  it("falls back to the first enabled tab when the uncontrolled value names nothing", () => {
    const instance = mount({ items: [items[1]!, items[2]!] , defaultValue: "missing" });
    expect(instance.api.selectedValue()).toBe("two");
    expect(selectedValues(instance.element)).toEqual(["two"]);
  });

  it("leaves a controlled tablist unselected when the host value names nothing", () => {
    const instance = mount({ items, value: "missing" });
    expect(instance.api.selectedValue()).toBeUndefined();
    expect(selectedValues(instance.element)).toEqual([]);
    // The panels stay mounted (the default) and none of them is active.
    expect(panelElements(instance.element)).toHaveLength(3);
    expect(panelElements(instance.element).every((panel) => panel.hidden)).toBe(true);
    expect(
      [...instance.element.querySelectorAll("[role=tab]")].every(
        (tab) => tab.getAttribute("aria-controls") !== null,
      ),
    ).toBe(true);
    // The tablist still has a way in.
    expect(tabbable(instance.element)).toHaveLength(1);
  });
});

describe("tabs selection", () => {
  it("selects on click and reports once", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    tabOf(instance.element, "two")?.click();
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("two");
    expect(selectedValues(instance.element)).toEqual(["two"]);
    expect(panelOf(instance.element, "two")?.textContent).toBe("Second");
    expect(tabOf(instance.element, "one")?.getAttribute("data-state")).toBe("inactive");
  });

  it("moves the tab stop to a clicked tab", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(tabbable(root)[0]).toBe(tabOf(root, "one"));
    tabOf(root, "three")?.click();
    settle();
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]).toBe(tabOf(root, "three"));
    expect(selectedValues(root)).toEqual(["three"]);
  });

  it("does not report a click on the already selected tab", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    tabOf(instance.element, "one")?.click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("renders a host value and reports a click without applying it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, value: "one", onValueChange });
    tabOf(instance.element, "two")?.click();
    settle();
    expect(onValueChange).toHaveBeenCalledWith("two");
    expect(selectedValues(instance.element)).toEqual(["one"]);
    instance.update({ items, value: "two", onValueChange });
    settle();
    expect(selectedValues(instance.element)).toEqual(["two"]);
    expect(panelOf(instance.element, "two")).not.toBeNull();
  });

  it("refuses to select a disabled tab", () => {
    const onValueChange = vi.fn();
    const withDisabled: TabItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const instance = mount({ items: withDisabled, onValueChange });
    expect(tabOf(instance.element, "two")?.getAttribute("aria-disabled")).toBe("true");
    expect(tabOf(instance.element, "two")?.getAttribute("data-disabled")).toBe("");
    tabOf(instance.element, "two")?.click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(selectedValues(instance.element)).toEqual(["one"]);
  });
});

describe("tabs keyboard", () => {
  it("moves focus and selects in automatic mode, and the tab stop follows", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    const root = instance.element;
    expect(press(tabOf(root, "one")!, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(tabOf(root, "two"));
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("two");
    expect(selectedValues(root)).toEqual(["two"]);
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]).toBe(tabOf(root, "two"));
  });

  it("wraps from the last tab to the first and back", () => {
    const instance = mount({ items, defaultValue: "three" });
    const root = instance.element;
    press(tabOf(root, "three")!, "ArrowRight");
    expect(document.activeElement).toBe(tabOf(root, "one"));
    settle();
    expect(selectedValues(root)).toEqual(["one"]);
    press(tabOf(root, "one")!, "ArrowLeft");
    expect(document.activeElement).toBe(tabOf(root, "three"));
  });

  it("moves only focus in manual mode, and activates on Enter and Space", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, activationMode: "manual", onValueChange });
    const root = instance.element;
    press(tabOf(root, "one")!, "ArrowRight");
    expect(document.activeElement).toBe(tabOf(root, "two"));
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(selectedValues(root)).toEqual(["one"]);
    expect(tabbable(root)[0]).toBe(tabOf(root, "two"));

    expect(press(tabOf(root, "two")!, "Enter")).toBe(true);
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("two");
    expect(selectedValues(root)).toEqual(["two"]);

    press(tabOf(root, "three")!, " ");
    settle();
    expect(selectedValues(root)).toEqual(["three"]);
  });

  it("goes to the ends with Home and End", () => {
    const instance = mount({ items });
    const root = instance.element;
    press(tabOf(root, "one")!, "End");
    expect(document.activeElement).toBe(tabOf(root, "three"));
    settle();
    expect(selectedValues(root)).toEqual(["three"]);
    press(tabOf(root, "three")!, "Home");
    expect(document.activeElement).toBe(tabOf(root, "one"));
    settle();
    expect(selectedValues(root)).toEqual(["one"]);
  });

  it("uses Up/Down when vertical and ignores the horizontal arrows", () => {
    const instance = mount({ items, orientation: "vertical" });
    const root = instance.element;
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(tablistOf(root).getAttribute("aria-orientation")).toBe("vertical");
    expect(press(tabOf(root, "one")!, "ArrowRight")).toBe(false);
    expect(press(tabOf(root, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(tabOf(root, "two"));
    settle();
    expect(selectedValues(root)).toEqual(["two"]);
  });

  it("follows the reading direction for a horizontal tablist", () => {
    const instance = mount({ items });
    const root = instance.element;
    root.setAttribute("dir", "rtl");
    expect(press(tabOf(root, "one")!, "ArrowLeft")).toBe(true);
    expect(document.activeElement).toBe(tabOf(root, "two"));
    settle();
    expect(selectedValues(root)).toEqual(["two"]);
    press(tabOf(root, "two")!, "ArrowRight");
    expect(document.activeElement).toBe(tabOf(root, "one"));
  });

  it("skips a disabled tab when moving and keeps one tab stop", () => {
    const withDisabled: TabItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const instance = mount({ items: withDisabled });
    const root = instance.element;
    expect(tabbable(root)).toHaveLength(1);
    press(tabOf(root, "one")!, "ArrowRight");
    expect(document.activeElement).toBe(tabOf(root, "three"));
    settle();
    expect(selectedValues(root)).toEqual(["three"]);
  });
});

describe("tabs disabled", () => {
  it("refuses every press while the whole tablist is disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, disabled: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(tabbable(root)).toHaveLength(0);
    for (const tab of tabElements(root)) {
      expect(tab.getAttribute("aria-disabled")).toBe("true");
    }
    tabOf(root, "two")?.click();
    press(tabOf(root, "one")!, "ArrowRight");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(selectedValues(root)).toEqual(["one"]);
  });
});

describe("tabs api", () => {
  it("selects and reports through the api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    instance.api.select("three");
    settle();
    expect(instance.api.selectedValue()).toBe("three");
    expect(onValueChange).toHaveBeenCalledWith("three");
    instance.api.select("missing");
    expect(instance.api.selectedValue()).toBe("three");
  });

  it("stops rendering after dispose", () => {
    const instance = mount({ items });
    const element = instance.element;
    instance.dispose();
    instance.update({ items, value: "three" });
    settle();
    expect(selectedValues(element)).toEqual(["one"]);
  });
});
describe("tabs ids", () => {
  it("derives every tab and panel id from the id prop on two instances", () => {
    const options = { id: "t", items, mountAllPanels: true };
    const a = mount(options);
    const b = mount(options);
    for (const instance of [a, b]) {
      for (const entry of items) {
        expect(tabOf(instance.element, entry.value)?.id).toBe("t-tab-" + entry.value);
        expect(tabOf(instance.element, entry.value)?.getAttribute("aria-controls")).toBe(
          "t-panel-" + entry.value,
        );
        expect(panelOf(instance.element, entry.value)?.id).toBe("t-panel-" + entry.value);
        expect(panelOf(instance.element, entry.value)?.getAttribute("aria-labelledby")).toBe(
          "t-tab-" + entry.value,
        );
      }
    }
  });

  it("gives each instance its own id set when none is passed", () => {
    const a = mount({ items, mountAllPanels: true });
    const b = mount({ items, mountAllPanels: true });
    for (const entry of items) {
      const firstTab = tabOf(a.element, entry.value)?.id;
      const firstPanel = panelOf(a.element, entry.value)?.id;
      expect(firstTab).toBeTruthy();
      expect(firstPanel).toBeTruthy();
      expect(firstTab).not.toBe(tabOf(b.element, entry.value)?.id);
      expect(firstPanel).not.toBe(panelOf(b.element, entry.value)?.id);
    }
  });
});
