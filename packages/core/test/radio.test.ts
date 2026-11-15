import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { RadioItem } from "../src/components/radio";
import { radio } from "../src/components/radio";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const THREE: RadioItem[] = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Bravo" },
  { value: "c", label: "Charlie" },
];

function mount(options: Parameters<typeof radio>[0] = {}) {
  const instance = radio(options);
  document.body.append(instance.element);
  return instance;
}

const itemsOf = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="radio"]'),
];

const itemAt = (root: Element, value: string): HTMLElement => {
  const element = root.querySelector<HTMLElement>(`[role="radio"][data-value="${value}"]`);
  if (!element) {
    throw new Error("missing radio: " + value);
  }
  return element;
};

const tabIndexAt = (root: Element, value: string): number =>
  itemAt(root, value).tabIndex;

const checkedValues = (root: Element): string[] =>
  itemsOf(root)
    .filter((item) => item.getAttribute("aria-checked") === "true")
    .map((item) => item.getAttribute("data-value") ?? "");

/** Presses a key the way a focused radio does: on the focused element, bubbling
 * to the group. Returns whether the group handled (prevented) it. */
function press(root: Element, name: string): boolean {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function focusItem(root: Element, value: string): void {
  itemAt(root, value).focus();
}

describe("radio group", () => {
  it("renders a labelled radiogroup with one radio per item", () => {
    const instance = mount({ items: THREE, label: "Flavour" });
    expect(instance.element.tagName).toBe("DIV");
    expect(instance.element.getAttribute("role")).toBe("radiogroup");
    expect(instance.element.getAttribute("aria-label")).toBe("Flavour");
    expect(instance.element.getAttribute("data-orientation")).toBe("vertical");
    const items = itemsOf(instance.element);
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.getAttribute("role"))).toEqual(["radio", "radio", "radio"]);
    expect(items.map((item) => item.textContent)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  it("marks the selected radio with aria-checked and a data-state", () => {
    const instance = mount({ items: THREE, defaultValue: "b" });
    expect(checkedValues(instance.element)).toEqual(["b"]);
    expect(itemAt(instance.element, "b").getAttribute("data-state")).toBe("checked");
    expect(itemAt(instance.element, "a").getAttribute("data-state")).toBe("unchecked");
    expect(instance.api.value()).toBe("b");
  });

  it("keeps exactly one tab stop, on the selected radio", () => {
    const instance = mount({ items: THREE, defaultValue: "b" });
    expect(itemsOf(instance.element).filter((item) => item.tabIndex === 0)).toHaveLength(1);
    expect(tabIndexAt(instance.element, "b")).toBe(0);
    expect(tabIndexAt(instance.element, "a")).toBe(-1);
    expect(tabIndexAt(instance.element, "c")).toBe(-1);
  });

  it("puts the tab stop on the first enabled radio when nothing is selected", () => {
    const instance = mount({
      items: [{ value: "a", label: "A", disabled: true }, ...THREE.slice(1)],
    });
    expect(tabIndexAt(instance.element, "a")).toBe(-1);
    expect(tabIndexAt(instance.element, "b")).toBe(0);
    expect(instance.api.focused()).toBe("b");
  });

  it("moves and selects with the vertical arrows, wrapping by default", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, defaultValue: "a", onValueChange });
    const root = instance.element;
    focusItem(root, "a");

    expect(press(root, "ArrowDown")).toBe(true);
    settle();
    expect(checkedValues(root)).toEqual(["b"]);
    expect(document.activeElement).toBe(itemAt(root, "b"));

    press(root, "ArrowUp");
    settle();
    expect(checkedValues(root)).toEqual(["a"]);
    expect(onValueChange.mock.calls).toEqual([["b"], ["a"]]);

    // Wrap: up from the first item lands on the last.
    press(root, "ArrowUp");
    settle();
    expect(checkedValues(root)).toEqual(["c"]);
  });

  it("stops at the ends when loop is off", () => {
    const instance = mount({ items: THREE, defaultValue: "c", loop: false });
    const root = instance.element;
    focusItem(root, "c");
    press(root, "ArrowDown");
    settle();
    expect(checkedValues(root)).toEqual(["c"]);
    expect(tabIndexAt(root, "c")).toBe(0);
  });

  it("ignores the horizontal arrows in a vertical group", () => {
    const instance = mount({ items: THREE, defaultValue: "a" });
    const root = instance.element;
    focusItem(root, "a");
    expect(press(root, "ArrowRight")).toBe(false);
    settle();
    expect(checkedValues(root)).toEqual(["a"]);
  });

  it("follows the reading direction for a horizontal group", () => {
    const instance = mount({ items: THREE, defaultValue: "a", orientation: "horizontal" });
    const root = instance.element;
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    focusItem(root, "a");
    press(root, "ArrowRight");
    settle();
    expect(checkedValues(root)).toEqual(["b"]);

    root.setAttribute("dir", "rtl");
    press(root, "ArrowRight");
    settle();
    // In RTL, "right" is the previous item.
    expect(checkedValues(root)).toEqual(["a"]);
  });

  it("moves focus but does not select on Home and End", () => {
    const instance = mount({ items: THREE, defaultValue: "b" });
    const root = instance.element;
    focusItem(root, "b");

    expect(press(root, "End")).toBe(true);
    settle();
    expect(document.activeElement).toBe(itemAt(root, "c"));
    expect(tabIndexAt(root, "c")).toBe(0);
    expect(checkedValues(root)).toEqual(["b"]);

    press(root, "Home");
    settle();
    expect(tabIndexAt(root, "a")).toBe(0);
    expect(checkedValues(root)).toEqual(["b"]);
  });

  it("selects the focused radio with Space", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, defaultValue: "a", onValueChange });
    const root = instance.element;
    focusItem(root, "a");
    press(root, "End");
    settle();
    expect(press(root, " ")).toBe(true);
    settle();
    expect(checkedValues(root)).toEqual(["c"]);
    expect(onValueChange).toHaveBeenCalledWith("c");
  });

  it("selects on click and reports it, but not for an already-selected radio", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, defaultValue: "a", onValueChange });
    itemAt(instance.element, "b").click();
    settle();
    expect(checkedValues(instance.element)).toEqual(["b"]);
    expect(onValueChange).toHaveBeenCalledTimes(1);

    itemAt(instance.element, "b").click();
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("skips a disabled radio, in movement and in the tab order", () => {
    const items: RadioItem[] = [
      { value: "a", label: "A" },
      { value: "b", label: "B", disabled: true },
      { value: "c", label: "C" },
    ];
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "a", onValueChange });
    const root = instance.element;
    expect(tabIndexAt(root, "b")).toBe(-1);
    expect(itemAt(root, "b").getAttribute("aria-disabled")).toBe("true");
    expect(itemAt(root, "b").getAttribute("data-disabled")).toBe("");

    focusItem(root, "a");
    press(root, "ArrowDown");
    settle();
    expect(checkedValues(root)).toEqual(["c"]);

    itemAt(root, "b").click();
    settle();
    expect(checkedValues(root)).toEqual(["c"]);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("refuses everything while the group is disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, defaultValue: "a", disabled: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(itemsOf(root).filter((item) => item.tabIndex === 0)).toHaveLength(0);
    expect(itemAt(root, "a").getAttribute("aria-disabled")).toBe("true");

    press(root, "ArrowDown");
    itemAt(root, "b").click();
    settle();
    expect(checkedValues(root)).toEqual(["a"]);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("lets a controlled host veto a click and follows its updates", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, value: "a", onValueChange });
    itemAt(instance.element, "b").click();
    settle();
    expect(onValueChange).toHaveBeenCalledWith("b");
    expect(checkedValues(instance.element)).toEqual(["a"]);

    instance.update({ items: THREE, value: "c" });
    settle();
    expect(checkedValues(instance.element)).toEqual(["c"]);
  });

  it("re-renders its items and orientation", () => {
    const instance = mount({ items: THREE, orientation: "vertical" });
    instance.update({
      items: [{ value: "x", label: "Ex" }, { value: "y", label: "Why" }],
      orientation: "horizontal",
    });
    settle();
    expect(itemsOf(instance.element)).toHaveLength(2);
    expect(instance.element.getAttribute("data-orientation")).toBe("horizontal");
    expect(instance.api.focused()).toBe("x");
  });

  it("can be driven from its api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, onValueChange });
    instance.api.select("b");
    settle();
    expect(instance.api.value()).toBe("b");
    expect(checkedValues(instance.element)).toEqual(["b"]);
    expect(onValueChange).toHaveBeenCalledWith("b");
  });

  it("stays inert after dispose", () => {
    const instance = mount({ items: THREE, defaultValue: "a" });
    instance.dispose();
    instance.update({ items: THREE, value: "c" });
    settle();
    expect(checkedValues(instance.element)).toEqual(["a"]);
  });
});
const STAR = { tag: "span", attrs: { "data-star": "" }, children: ["\u2605"] };

describe("radio custom content", () => {
  it("renders an item's icon in an aria-hidden data-icon wrapper", () => {
    const items: RadioItem[] = [
      { value: "a", label: "Alpha", icon: [STAR] },
      { value: "b", label: "Bravo" },
    ];
    const instance = mount({ items, label: "Flavour" });
    const icon = itemAt(instance.element, "a").querySelector("[data-icon]");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[data-star]")).not.toBeNull();
    // An item without an icon renders no icon hook at all.
    expect(itemAt(instance.element, "b").querySelector("[data-icon]")).toBeNull();
  });

  it("renders an item's description in a data-description hook", () => {
    const items: RadioItem[] = [
      { value: "a", label: "Alpha", description: "The first letter" },
      { value: "b", label: "Bravo" },
    ];
    const instance = mount({ items, label: "Flavour" });
    expect(itemAt(instance.element, "a").querySelector("[data-description]")?.textContent).toBe(
      "The first letter",
    );
    expect(itemAt(instance.element, "b").querySelector("[data-description]")).toBeNull();
    // The visible label keeps its own hook between the two slots.
    expect(itemAt(instance.element, "a").querySelector("[data-label]")?.textContent).toBe("Alpha");
  });

  it("keeps the accessible name to the label", () => {
    const items: RadioItem[] = [
      { value: "a", label: "Alpha", description: "The first letter", icon: [STAR] },
    ];
    const instance = mount({ items, label: "Flavour" });
    // The icon is hidden and the description is presentational, so the name is
    // exactly the label rather than the concatenation of everything rendered.
    expect(itemAt(instance.element, "a").getAttribute("aria-label")).toBe("Alpha");
  });

  it("replaces the drawn mark in every radio when the group gives an indicator", () => {
    const instance = mount({
      items: THREE,
      label: "Flavour",
      defaultValue: "a",
      indicator: [STAR],
    });
    for (const value of ["a", "b", "c"]) {
      const indicator = itemAt(instance.element, value).querySelector("[data-indicator]");
      expect(indicator?.getAttribute("aria-hidden")).toBe("true");
      expect(indicator?.querySelector("[data-star]")).not.toBeNull();
    }
    expect(itemAt(instance.element, "b").querySelector("[data-indicator]")?.getAttribute("data-state")).toBe(
      "unchecked",
    );
    expect(itemAt(instance.element, "a").querySelector("[data-indicator]")?.getAttribute("data-state")).toBe(
      "checked",
    );
  });

  it("renders no mark wrapper when the group gives no indicator", () => {
    const instance = mount({ items: THREE, label: "Flavour" });
    expect(instance.element.querySelector("[data-indicator]")).toBeNull();
  });

  it("keeps moving and selecting with descriptions and icons present", () => {
    const items: RadioItem[] = [
      { value: "a", label: "Alpha", description: "First", icon: [STAR] },
      { value: "b", label: "Bravo", description: "Second" },
    ];
    const onValueChange = vi.fn();
    const instance = mount({ items, label: "Flavour", defaultValue: "a", onValueChange });
    const root = instance.element;
    itemAt(root, "a").focus();
    expect(press(root, "ArrowDown")).toBe(true);
    settle();
    expect(checkedValues(root)).toEqual(["b"]);
    expect(document.activeElement).toBe(itemAt(root, "b"));
    expect(onValueChange).toHaveBeenCalledWith("b");
  });
});
