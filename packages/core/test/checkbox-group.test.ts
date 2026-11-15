import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CheckboxGroupItem } from "../src/components/checkbox-group";
import { checkboxGroup } from "../src/components/checkbox-group";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const THREE: CheckboxGroupItem[] = [
  { id: "news", label: "Newsletter" },
  { id: "offers", label: "Offers" },
  { id: "events", label: "Events" },
];

function mount(options: Parameters<typeof checkboxGroup>[0] = {}) {
  const instance = checkboxGroup(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

const controlsOf = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="checkbox"]'),
];

const controlAt = (root: Element, id: string): HTMLElement => {
  const element = root.querySelector<HTMLElement>(`[role="checkbox"][data-value="${id}"]`);
  if (!element) {
    throw new Error("missing checkbox: " + id);
  }
  return element;
};

const rowAt = (root: Element, id: string): HTMLElement =>
  controlAt(root, id).parentElement as HTMLElement;

const checkedIds = (root: Element): string[] =>
  controlsOf(root)
    .filter((control) => control.getAttribute("aria-checked") === "true")
    .map((control) => control.getAttribute("data-value") ?? "");

const tabStops = (root: Element): string[] =>
  controlsOf(root)
    .filter((control) => control.tabIndex === 0)
    .map((control) => control.getAttribute("data-value") ?? "");

/** Presses a key on the focused control, bubbling to the group. Returns whether
 * anything handled (prevented) it. */
function press(root: Element, name: string): boolean {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("checkbox group", () => {
  it("renders a labelled role=group with an orientation and a count", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Updates");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-count")).toBe("3");
    expect(root.getAttribute("data-disabled")).toBeNull();
  });

  it("renders one role=checkbox per item, in item order", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    const controls = controlsOf(instance.element);
    expect(controls).toHaveLength(3);
    expect(controls.map((control) => control.getAttribute("data-value"))).toEqual([
      "news",
      "offers",
      "events",
    ]);
    // The label is a sibling of the control (the control is the drawn box), so
    // it is read from the row.
    expect(
      controls.map(
        (control) => control.parentElement?.querySelector("[data-label]")?.textContent,
      ),
    ).toEqual(["Newsletter", "Offers", "Events"]);
  });

  it("names each box from its label and hides the drawn mark", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    const control = controlAt(instance.element, "news");
    expect(control.getAttribute("aria-label")).toBe("Newsletter");
    const indicator = control.querySelector("[data-indicator]");
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
    expect(indicator?.getAttribute("data-state")).toBe("unchecked");
  });

  it("starts from defaultValue and reports the state per box", () => {
    const instance = mount({ items: THREE, label: "Updates", defaultValue: ["offers"] });
    expect(checkedIds(instance.element)).toEqual(["offers"]);
    expect(controlAt(instance.element, "offers").getAttribute("data-state")).toBe("checked");
    expect(controlAt(instance.element, "news").getAttribute("data-state")).toBe("unchecked");
    expect(rowAt(instance.element, "offers").getAttribute("data-state")).toBe("checked");
    expect(instance.api.values()).toEqual(["offers"]);
  });

  it("keeps exactly one tab stop, on the first enabled box when nothing is chosen", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    expect(tabStops(instance.element)).toEqual(["news"]);
    expect(controlAt(instance.element, "offers").tabIndex).toBe(-1);
  });

  it("toggles a box and reports it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, label: "Updates", onValueChange });
    rowAt(instance.element, "offers").click();
    settle();
    expect(checkedIds(instance.element)).toEqual(["offers"]);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith(["offers"]);
  });

  it("toggles back off", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      items: THREE,
      label: "Updates",
      defaultValue: ["offers"],
      onValueChange,
    });
    controlAt(instance.element, "offers").click();
    settle();
    expect(checkedIds(instance.element)).toEqual([]);
    expect(onValueChange).toHaveBeenCalledWith([]);
  });

  it("reports the ids in item order, not click order, and as a new array each time", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, label: "Updates", onValueChange });
    controlAt(instance.element, "events").click();
    settle();
    controlAt(instance.element, "news").click();
    settle();
    expect(onValueChange.mock.calls).toEqual([[["events"]], [["news", "events"]]]);

    const first = instance.api.values();
    const second = instance.api.values();
    expect(first).toEqual(["news", "events"]);
    expect(first).not.toBe(second);
  });

  it("drops duplicate and unknown ids from the rendered value", () => {
    const instance = mount({
      items: THREE,
      label: "Updates",
      value: ["offers", "offers", "gone"],
    });
    expect(checkedIds(instance.element)).toEqual(["offers"]);
    expect(instance.api.values()).toEqual(["offers"]);
  });

  it("lets a controlled host veto a press and follows its updates", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, label: "Updates", value: [], onValueChange });
    rowAt(instance.element, "news").click();
    settle();
    expect(onValueChange).toHaveBeenCalledWith(["news"]);
    expect(checkedIds(instance.element)).toEqual([]);

    instance.update({ items: THREE, label: "Updates", value: ["events"] });
    settle();
    expect(checkedIds(instance.element)).toEqual(["events"]);
  });

  it("disables every box while the group is disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      items: THREE,
      label: "Updates",
      defaultValue: ["news"],
      disabled: true,
      onValueChange,
    });
    const root = instance.element;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.getAttribute("data-disabled")).toBe("");
    for (const control of controlsOf(root)) {
      expect(control.getAttribute("aria-disabled")).toBe("true");
      expect(control.getAttribute("data-disabled")).toBe("");
    }
    // No tab stop at all, rather than one that goes nowhere.
    expect(tabStops(root)).toEqual([]);

    rowAt(root, "offers").click();
    press(root, " ");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(checkedIds(root)).toEqual(["news"]);
  });

  it("refuses a disabled box and skips it when moving", () => {
    const items: CheckboxGroupItem[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B", disabled: true },
      { id: "c", label: "C" },
    ];
    const onValueChange = vi.fn();
    const instance = mount({ items, label: "Updates", onValueChange });
    const root = instance.element;
    expect(controlAt(root, "b").getAttribute("aria-disabled")).toBe("true");
    expect(controlAt(root, "b").tabIndex).toBe(-1);

    controlAt(root, "b").click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();

    controlAt(root, "a").focus();
    press(root, "ArrowDown");
    settle();
    expect(document.activeElement).toBe(controlAt(root, "c"));
    expect(tabStops(root)).toEqual(["c"]);
  });

  it("moves the tab stop and focus with the vertical arrows", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    const root = instance.element;
    controlAt(root, "news").focus();

    expect(press(root, "ArrowDown")).toBe(true);
    settle();
    expect(document.activeElement).toBe(controlAt(root, "offers"));
    expect(tabStops(root)).toEqual(["offers"]);

    press(root, "ArrowUp");
    settle();
    expect(document.activeElement).toBe(controlAt(root, "news"));
    expect(tabStops(root)).toEqual(["news"]);
  });

  it("clamps at the ends instead of wrapping", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    const root = instance.element;
    controlAt(root, "news").focus();
    press(root, "ArrowUp");
    settle();
    expect(document.activeElement).toBe(controlAt(root, "news"));

    controlAt(root, "events").focus();
    press(root, "ArrowDown");
    settle();
    expect(document.activeElement).toBe(controlAt(root, "events"));
    expect(tabStops(root)).toEqual(["events"]);
  });

  it("uses the horizontal arrows only in a horizontal group", () => {
    const vertical = mount({ items: THREE, label: "Updates" });
    controlAt(vertical.element, "news").focus();
    expect(press(vertical.element, "ArrowRight")).toBe(false);
    settle();
    expect(document.activeElement).toBe(controlAt(vertical.element, "news"));

    const horizontal = mount({
      items: THREE,
      label: "Updates",
      orientation: "horizontal",
    });
    expect(horizontal.element.getAttribute("data-orientation")).toBe("horizontal");
    controlAt(horizontal.element, "news").focus();
    press(horizontal.element, "ArrowRight");
    settle();
    expect(document.activeElement).toBe(controlAt(horizontal.element, "offers"));
  });

  it("jumps to the first and last enabled box with Home and End", () => {
    const items: CheckboxGroupItem[] = [
      { id: "a", label: "A", disabled: true },
      { id: "b", label: "B" },
      { id: "c", label: "C" },
    ];
    const instance = mount({ items, label: "Updates" });
    const root = instance.element;
    controlAt(root, "b").focus();

    press(root, "End");
    settle();
    expect(document.activeElement).toBe(controlAt(root, "c"));
    press(root, "Home");
    settle();
    // Home skips the disabled first box.
    expect(document.activeElement).toBe(controlAt(root, "b"));
    expect(tabStops(root)).toEqual(["b"]);
  });

  it("toggles the focused box with Space", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, label: "Updates", onValueChange });
    const root = instance.element;
    controlAt(root, "offers").focus();

    expect(press(root, " ")).toBe(true);
    settle();
    expect(checkedIds(root)).toEqual(["offers"]);
    expect(onValueChange).toHaveBeenCalledWith(["offers"]);

    press(root, "Spacebar");
    settle();
    expect(checkedIds(root)).toEqual([]);
  });

  it("renders a description with its own hook", () => {
    const items: CheckboxGroupItem[] = [
      { id: "news", label: "Newsletter", description: "A weekly digest" },
    ];
    const instance = mount({ items, label: "Updates" });
    const description = controlAt(instance.element, "news").parentElement?.querySelector(
      "[data-description]",
    );
    expect(description?.textContent).toBe("A weekly digest");
    // The name stays the label: the description is not part of it.
    expect(controlAt(instance.element, "news").getAttribute("aria-label")).toBe("Newsletter");
  });

  it("renders an empty group when it has no items", () => {
    const instance = mount({ items: [], label: "Updates" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-count")).toBe("0");
    expect(controlsOf(root)).toHaveLength(0);
    expect(tabStops(root)).toEqual([]);

    instance.update({ items: THREE, label: "Updates" });
    settle();
    expect(controlsOf(root)).toHaveLength(3);
    expect(tabStops(root)).toEqual(["news"]);
  });

  it("keeps each box's identity and state when the items are reordered", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      items: THREE,
      label: "Updates",
      defaultValue: ["offers"],
      onValueChange,
    });
    instance.update({
      items: [...THREE].reverse(),
      label: "Updates",
      defaultValue: ["offers"],
      onValueChange,
    });
    settle();
    const root = instance.element;
    expect(controlsOf(root).map((control) => control.getAttribute("data-value"))).toEqual([
      "events",
      "offers",
      "news",
    ]);
    expect(checkedIds(root)).toEqual(["offers"]);
    // The reordered item list is the order the reported list follows, so the
    // newly chosen box comes first even though "offers" was chosen earlier.
    expect(instance.api.values()).toEqual(["offers"]);
    controlAt(root, "events").click();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith(["events", "offers"]);
  });

  it("can be driven from its api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items: THREE, label: "Updates", onValueChange });
    instance.api.toggle("events");
    settle();
    expect(instance.api.values()).toEqual(["events"]);
    expect(onValueChange).toHaveBeenCalledWith(["events"]);
    instance.api.toggle("events");
    settle();
    expect(instance.api.values()).toEqual([]);
    // An unknown id is ignored rather than invented.
    instance.api.toggle("gone");
    settle();
    expect(instance.api.values()).toEqual([]);
  });

  it("stays inert after dispose", () => {
    const instance = mount({ items: THREE, label: "Updates" });
    instance.dispose();
    instance.update({ items: THREE, label: "Updates", value: ["news"] });
    settle();
    expect(checkedIds(instance.element)).toEqual([]);
  });
});
