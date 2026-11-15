import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { accordion, normalizeOpen } from "../src/components/accordion";
import type { AccordionItem } from "../src/components/accordion";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof accordion>[0] = {}) {
  const instance = accordion(options);
  document.body.append(instance.element);
  return instance;
}

const items: AccordionItem[] = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
  { value: "three", label: "Three" },
];

const triggers = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button"),
];
const panels = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="region"]'),
];
const trigger = (root: Element, value: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('button[data-value="' + value + '"]');
const panel = (root: Element, value: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[id$="-panel-' + value + '"]');
const tabbable = (root: Element): HTMLElement[] =>
  triggers(root).filter((element) => element.getAttribute("tabindex") === "0");
const tabbableValue = (root: Element): string | null | undefined =>
  tabbable(root)[0]?.getAttribute("data-value");

// Dispatches a keydown the way a browser delivers it, on the focused element and
// bubbling up. The return value is whether the component claimed the key.
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("normalizeOpen", () => {
  it("dedupes and truncates for single mode", () => {
    expect(normalizeOpen([], "single")).toEqual([]);
    expect(normalizeOpen(["a", "a", "b"], "multiple")).toEqual(["a", "b"]);
    expect(normalizeOpen(["a", "b", "c"], "single")).toEqual(["a"]);
    expect(normalizeOpen(["b", "a", "b"], "single")).toEqual(["b"]);
  });
});

describe("accordion rendering", () => {
  it("renders one closed trigger per item and no panels", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    expect(triggers(root)).toHaveLength(3);
    expect(panels(root)).toHaveLength(0);
    for (const element of triggers(root)) {
      expect(element.getAttribute("type")).toBe("button");
      expect(element.getAttribute("aria-expanded")).toBe("false");
      expect(element.getAttribute("data-state")).toBe("closed");
      expect(element.hasAttribute("aria-disabled")).toBe(false);
    }
  });

  it("wires trigger and panel ids from the id prop", () => {
    const instance = mount({ id: "acc", items, defaultValue: ["one"] });
    const root = instance.element;
    const first = trigger(root, "one");
    expect(first?.id).toBe("acc-trigger-one");
    expect(first?.getAttribute("aria-controls")).toBe("acc-panel-one");
    const region = panel(root, "one");
    expect(region?.id).toBe("acc-panel-one");
    expect(region?.getAttribute("role")).toBe("region");
    expect(region?.getAttribute("aria-labelledby")).toBe("acc-trigger-one");
  });

  it("gives each instance a unique id when the host passes none", () => {
    const a = mount({ items });
    const b = mount({ items });
    const firstId = trigger(a.element, "one")?.id;
    const secondId = trigger(b.element, "one")?.id;
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
    expect(firstId?.endsWith("-trigger-one")).toBe(true);
  });

  it("renders the content of an open panel", () => {
    const withBody: AccordionItem[] = [
      { value: "one", label: "One", content: [{ tag: "p", children: ["Body"] }] },
    ];
    const instance = mount({ items: withBody, defaultValue: ["one"] });
    expect(panel(instance.element, "one")?.textContent).toBe("Body");
    expect(panels(instance.element)[0]?.tagName).toBe("DIV");
  });

  it("keeps closed panels mounted and hidden when keepMounted is set", () => {
    const instance = mount({ items, keepMounted: true });
    expect(panels(instance.element)).toHaveLength(3);
    expect(panel(instance.element, "one")?.hidden).toBe(true);
    trigger(instance.element, "one")?.click();
    settle();
    expect(panel(instance.element, "one")?.hidden).toBe(false);
  });
});

describe("accordion open state", () => {
  it("opens the defaultValue panels", () => {
    const instance = mount({ items, defaultValue: ["two"] });
    expect(trigger(instance.element, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(trigger(instance.element, "two")?.getAttribute("data-state")).toBe("open");
    expect(panels(instance.element)).toHaveLength(1);
  });

  it("closes the previous item when a single accordion opens another", () => {
    const instance = mount({ items, defaultValue: ["one"] });
    trigger(instance.element, "two")?.click();
    settle();
    expect(trigger(instance.element, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(instance.element, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(panels(instance.element)).toHaveLength(1);
    expect(instance.api.openValues()).toEqual(["two"]);
  });

  it("keeps several items open in multiple mode", () => {
    const instance = mount({ items, type: "multiple" });
    trigger(instance.element, "one")?.click();
    trigger(instance.element, "three")?.click();
    settle();
    expect(instance.api.openValues()).toEqual(["one", "three"]);
    expect(panels(instance.element)).toHaveLength(2);
  });

  it("refuses to close the last open item when collapsible is false", () => {
    const instance = mount({ items, defaultValue: ["one"], collapsible: false });
    trigger(instance.element, "one")?.click();
    settle();
    expect(trigger(instance.element, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.openValues()).toEqual(["one"]);
    // It still opens another item: refusing to close is not refusing to move.
    trigger(instance.element, "two")?.click();
    settle();
    expect(instance.api.openValues()).toEqual(["two"]);
  });

  it("closes the open item again by default", () => {
    const instance = mount({ items, defaultValue: ["one"] });
    trigger(instance.element, "one")?.click();
    settle();
    expect(instance.api.openValues()).toEqual([]);
    expect(panels(instance.element)).toHaveLength(0);
  });

  it("shows only the first value when single mode is given several", () => {
    const instance = mount({ items, value: ["one", "three"], type: "single" });
    expect(instance.api.openValues()).toEqual(["one"]);
    expect(panels(instance.element)).toHaveLength(1);
  });

  it("reports the next open set once per press", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, type: "multiple", onValueChange });
    trigger(instance.element, "one")?.click();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(["one"]);
    trigger(instance.element, "two")?.click();
    expect(onValueChange).toHaveBeenCalledTimes(2);
    expect(onValueChange).toHaveBeenLastCalledWith(["one", "two"]);
  });
});

describe("accordion controlled", () => {
  it("renders the host value and reports a press without applying it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, value: [], type: "multiple", onValueChange });
    trigger(instance.element, "one")?.click();
    settle();
    expect(onValueChange).toHaveBeenCalledWith(["one"]);
    expect(trigger(instance.element, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(panels(instance.element)).toHaveLength(0);
  });

  it("follows the host value through update", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, value: ["one"], type: "multiple", onValueChange });
    expect(panels(instance.element)).toHaveLength(1);
    instance.update({ items, value: ["two"], type: "multiple", onValueChange });
    settle();
    expect(trigger(instance.element, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(instance.element, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(panels(instance.element)).toHaveLength(1);
  });
});

describe("accordion keyboard", () => {
  it("puts exactly one trigger in the tab order", () => {
    const instance = mount({ items, defaultValue: ["two"] });
    expect(tabbable(instance.element)).toHaveLength(1);
    // The open item is the preferred tab stop; the rest are -1.
    expect(tabbableValue(instance.element)).toBe("two");
    for (const element of triggers(instance.element)) {
      expect(element.getAttribute("tabindex")).toBe(
        element === tabbable(instance.element)[0] ? "0" : "-1",
      );
    }
  });

  it("moves focus with the arrows and the tab stop follows", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(tabbableValue(root)).toBe("one");
    expect(press(trigger(root, "one")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(root, "two"));
    settle();
    expect(tabbableValue(root)).toBe("two");
    expect(tabbable(root)).toHaveLength(1);

    press(trigger(root, "two")!, "ArrowUp");
    expect(document.activeElement).toBe(trigger(root, "one"));
  });

  it("moves to the ends with Home and End and clamps at them", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(press(trigger(root, "one")!, "End")).toBe(true);
    expect(document.activeElement).toBe(trigger(root, "three"));
    // The end of the list clamps: there is nothing after the last trigger.
    expect(press(trigger(root, "three")!, "ArrowDown")).toBe(false);
    expect(document.activeElement).toBe(trigger(root, "three"));
    press(trigger(root, "three")!, "Home");
    expect(document.activeElement).toBe(trigger(root, "one"));
  });

  it("toggles on Enter and on Space, claiming the key from the native button", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(press(trigger(root, "one")!, "Enter")).toBe(true);
    settle();
    expect(trigger(root, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(press(trigger(root, "one")!, " ")).toBe(true);
    settle();
    expect(trigger(root, "one")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("skips a disabled item when moving and cannot open it", () => {
    const onValueChange = vi.fn();
    const withDisabled: AccordionItem[] = [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ];
    const instance = mount({ items: withDisabled, onValueChange });
    const root = instance.element;
    press(trigger(root, "one")!, "ArrowDown");
    expect(document.activeElement).toBe(trigger(root, "three"));
    expect(trigger(root, "two")?.getAttribute("aria-disabled")).toBe("true");
    expect(trigger(root, "two")?.getAttribute("data-disabled")).toBe("");
    trigger(root, "two")?.click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panels(root)).toHaveLength(0);
  });
});

describe("accordion disabled", () => {
  it("refuses every press while disabled and leaves no tab stop", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, disabled: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(tabbable(root)).toHaveLength(0);
    for (const element of triggers(root)) {
      expect(element.getAttribute("aria-disabled")).toBe("true");
      expect(element.getAttribute("tabindex")).toBe("-1");
    }
    trigger(root, "one")?.click();
    press(trigger(root, "one")!, "Enter");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panels(root)).toHaveLength(0);
    expect(instance.api.openValues()).toEqual([]);
  });
});

describe("accordion api", () => {
  it("reports and toggles through the api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, type: "multiple", onValueChange });
    instance.api.toggle("one");
    expect(instance.api.openValues()).toEqual(["one"]);
    instance.api.toggle("one");
    expect(instance.api.openValues()).toEqual([]);
    instance.api.toggle("missing");
    expect(onValueChange).toHaveBeenCalledTimes(2);
  });

  it("stops rendering after dispose", () => {
    const instance = mount({ items });
    const element = instance.element;
    instance.dispose();
    instance.update({ items, defaultValue: ["one"] });
    settle();
    expect(trigger(element, "one")?.getAttribute("aria-expanded")).toBe("false");
  });
});
describe("accordion ids", () => {
  it("derives every trigger and panel id from the id prop on two instances", () => {
    const options = { id: "acc", items, defaultValue: ["one"], keepMounted: true };
    const a = mount(options);
    const b = mount(options);
    for (const instance of [a, b]) {
      for (const entry of items) {
        expect(trigger(instance.element, entry.value)?.id).toBe("acc-trigger-" + entry.value);
        expect(trigger(instance.element, entry.value)?.getAttribute("aria-controls")).toBe(
          "acc-panel-" + entry.value,
        );
        const region = panel(instance.element, entry.value);
        expect(region?.id).toBe("acc-panel-" + entry.value);
        expect(region?.getAttribute("aria-labelledby")).toBe("acc-trigger-" + entry.value);
      }
    }
  });

  it("gives each instance its own id set when none is passed", () => {
    const a = mount({ items, defaultValue: ["one"], keepMounted: true });
    const b = mount({ items, defaultValue: ["one"], keepMounted: true });
    for (const entry of items) {
      const firstTrigger = trigger(a.element, entry.value)?.id;
      const firstPanel = panel(a.element, entry.value)?.id;
      expect(firstTrigger).toBeTruthy();
      expect(firstPanel).toBeTruthy();
      expect(firstTrigger).not.toBe(trigger(b.element, entry.value)?.id);
      expect(firstPanel).not.toBe(panel(b.element, entry.value)?.id);
    }
  });
});

describe("accordion headings", () => {
  it("wraps each trigger in an h3 by default", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(root.querySelectorAll("h3")).toHaveLength(3);
    for (const entry of items) {
      const button = trigger(root, entry.value);
      expect(button?.parentElement?.tagName).toBe("H3");
      // The heading sits inside the item wrapper, so a section still owns its
      // state attributes and the heading adds only the outline level.
      expect(button?.parentElement?.parentElement?.getAttribute("data-value")).toBe(entry.value);
    }
  });

  it("takes the heading level from headingLevel", () => {
    const instance = mount({ items, headingLevel: 2 });
    expect(trigger(instance.element, "one")?.parentElement?.tagName).toBe("H2");
    expect(instance.element.querySelectorAll("h2")).toHaveLength(3);
  });

  it("clamps the heading level to 1..6", () => {
    const low = mount({ items, headingLevel: 0 });
    expect(trigger(low.element, "one")?.parentElement?.tagName).toBe("H1");
    const high = mount({ items, headingLevel: 99 });
    expect(trigger(high.element, "one")?.parentElement?.tagName).toBe("H6");
  });

  it("keeps the panel labelled by the trigger button, not the heading", () => {
    const instance = mount({ items, defaultValue: ["one"], headingLevel: 2 });
    const button = trigger(instance.element, "one");
    const region = panel(instance.element, "one");
    expect(button).not.toBeNull();
    expect(button?.parentElement?.tagName).toBe("H2");
    expect(button?.parentElement?.hasAttribute("id")).toBe(false);
    expect(region?.getAttribute("aria-labelledby")).toBe(button?.id);
  });
});
