import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { normalizeValues, toggleGroup } from "../src/components/toggle-group";
import type { ToggleGroupItem } from "../src/components/toggle-group";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof toggleGroup>[0] = {}) {
  const instance = toggleGroup(options);
  document.body.append(instance.element);
  return instance;
}

const items: ToggleGroupItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

const buttons = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button"),
];
const buttonOf = (root: Element, value: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('button[data-value="' + value + '"]');
const pressedValues = (root: Element): (string | null)[] =>
  buttons(root)
    .filter((element) => element.getAttribute("aria-pressed") === "true")
    .map((element) => element.getAttribute("data-value"));
const tabbable = (root: Element): HTMLElement[] =>
  buttons(root).filter((element) => element.getAttribute("tabindex") === "0");

const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("normalizeValues", () => {
  it("dedupes and truncates for single mode", () => {
    expect(normalizeValues([], "single")).toEqual([]);
    expect(normalizeValues(["a", "a", "b"], "multiple")).toEqual(["a", "b"]);
    expect(normalizeValues(["a", "b", "c"], "single")).toEqual(["a"]);
  });
});

describe("toggle group rendering", () => {
  it("renders a group of unpressed toggle buttons", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(buttons(root)).toHaveLength(3);
    for (const button of buttons(root)) {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(button.getAttribute("data-state")).toBe("off");
    }
    expect(pressedValues(root)).toEqual([]);
  });

  it("names the group from the label prop", () => {
    expect(mount({ items, label: "Formatting" }).element.getAttribute("aria-label")).toBe(
      "Formatting",
    );
    expect(mount({ items }).element.hasAttribute("aria-label")).toBe(false);
  });

  it("presses the defaultValue values", () => {
    const instance = mount({ items, type: "multiple", defaultValue: ["bold", "italic"] });
    expect(pressedValues(instance.element)).toEqual(["bold", "italic"]);
    expect(instance.api.values()).toEqual(["bold", "italic"]);
  });

  it("keeps at most one value when single mode is given several", () => {
    const instance = mount({ items, type: "single", value: ["bold", "italic"] });
    expect(pressedValues(instance.element)).toEqual(["bold"]);
    expect(instance.api.values()).toEqual(["bold"]);
  });
});

describe("toggle group selection", () => {
  it("replaces the pressed button in single mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    buttonOf(instance.element, "bold")?.click();
    settle();
    expect(pressedValues(instance.element)).toEqual(["bold"]);
    buttonOf(instance.element, "italic")?.click();
    settle();
    expect(pressedValues(instance.element)).toEqual(["italic"]);
    expect(onValueChange).toHaveBeenCalledTimes(2);
    expect(onValueChange).toHaveBeenLastCalledWith(["italic"]);
  });

  it("lets a single toggle be pressed again to leave none pressed", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    buttonOf(instance.element, "bold")?.click();
    settle();
    buttonOf(instance.element, "bold")?.click();
    settle();
    expect(pressedValues(instance.element)).toEqual([]);
    expect(onValueChange).toHaveBeenLastCalledWith([]);
  });

  it("toggles each button independently in multiple mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, type: "multiple", onValueChange });
    buttonOf(instance.element, "bold")?.click();
    buttonOf(instance.element, "underline")?.click();
    settle();
    expect(instance.api.values()).toEqual(["bold", "underline"]);
    buttonOf(instance.element, "bold")?.click();
    settle();
    expect(instance.api.values()).toEqual(["underline"]);
    expect(onValueChange).toHaveBeenLastCalledWith(["underline"]);
  });

  it("renders a host value and reports a press without applying it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, type: "multiple", value: [], onValueChange });
    buttonOf(instance.element, "bold")?.click();
    settle();
    expect(onValueChange).toHaveBeenCalledWith(["bold"]);
    expect(pressedValues(instance.element)).toEqual([]);
    instance.update({ items, type: "multiple", value: ["bold"], onValueChange });
    settle();
    expect(pressedValues(instance.element)).toEqual(["bold"]);
  });

  it("refuses to press a disabled button", () => {
    const onValueChange = vi.fn();
    const withDisabled: ToggleGroupItem[] = [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic", disabled: true },
    ];
    const instance = mount({ items: withDisabled, onValueChange });
    expect(buttonOf(instance.element, "italic")?.getAttribute("aria-disabled")).toBe("true");
    expect(buttonOf(instance.element, "italic")?.getAttribute("data-disabled")).toBe("");
    buttonOf(instance.element, "italic")?.click();
    press(buttonOf(instance.element, "italic")!, " ");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(pressedValues(instance.element)).toEqual([]);
  });

  it("refuses everything while the whole group is disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, disabled: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(tabbable(root)).toHaveLength(0);
    for (const button of buttons(root)) {
      expect(button.getAttribute("aria-disabled")).toBe("true");
      expect(button.getAttribute("tabindex")).toBe("-1");
    }
    buttonOf(root, "bold")?.click();
    press(buttonOf(root, "bold")!, "Enter");
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(instance.api.values()).toEqual([]);
  });
});

describe("toggle group keyboard", () => {
  it("puts one button in the tab order, preferring a pressed one", () => {
    const plain = mount({ items });
    expect(tabbable(plain.element)).toHaveLength(1);
    expect(tabbable(plain.element)[0]).toBe(buttonOf(plain.element, "bold"));

    const pressed = mount({ items, type: "multiple", defaultValue: ["italic"] });
    expect(tabbable(pressed.element)[0]).toBe(buttonOf(pressed.element, "italic"));
  });

  it("moves focus without changing the value and clamps at the ends", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, onValueChange });
    const root = instance.element;
    expect(press(buttonOf(root, "bold")!, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(buttonOf(root, "italic"));
    settle();
    expect(tabbable(root)[0]).toBe(buttonOf(root, "italic"));
    expect(onValueChange).not.toHaveBeenCalled();

    press(buttonOf(root, "italic")!, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(root, "underline"));
    // The end of the group clamps: nothing moves past the last button.
    press(buttonOf(root, "underline")!, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(root, "underline"));
    press(buttonOf(root, "underline")!, "ArrowLeft");
    expect(document.activeElement).toBe(buttonOf(root, "italic"));
  });

  it("goes to the ends with Home and End", () => {
    const instance = mount({ items });
    const root = instance.element;
    press(buttonOf(root, "bold")!, "End");
    expect(document.activeElement).toBe(buttonOf(root, "underline"));
    press(buttonOf(root, "underline")!, "Home");
    expect(document.activeElement).toBe(buttonOf(root, "bold"));
  });

  it("uses Up/Down when vertical and ignores the horizontal arrows", () => {
    const instance = mount({ items, orientation: "vertical" });
    const root = instance.element;
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    expect(press(buttonOf(root, "bold")!, "ArrowRight")).toBe(false);
    expect(press(buttonOf(root, "bold")!, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(buttonOf(root, "italic"));
  });

  it("follows the reading direction for a horizontal group", () => {
    const instance = mount({ items });
    const root = instance.element;
    root.setAttribute("dir", "rtl");
    expect(press(buttonOf(root, "bold")!, "ArrowLeft")).toBe(true);
    expect(document.activeElement).toBe(buttonOf(root, "italic"));
    press(buttonOf(root, "italic")!, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(root, "bold"));
  });

  it("toggles on Enter and on Space, claiming the key from the native button", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(press(buttonOf(root, "bold")!, "Enter")).toBe(true);
    settle();
    expect(pressedValues(root)).toEqual(["bold"]);
    expect(press(buttonOf(root, "bold")!, " ")).toBe(true);
    settle();
    expect(pressedValues(root)).toEqual([]);
  });

  it("skips a disabled button when moving", () => {
    const withDisabled: ToggleGroupItem[] = [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic", disabled: true },
      { value: "underline", label: "Underline" },
    ];
    const instance = mount({ items: withDisabled });
    const root = instance.element;
    press(buttonOf(root, "bold")!, "ArrowRight");
    expect(document.activeElement).toBe(buttonOf(root, "underline"));
  });
});

describe("toggle group ARIA semantics", () => {
  it("is a group of pressed buttons, not a radio group", () => {
    // Documented contract: single-select toggle groups keep aria-pressed and role
    // group; the radio group is a different component.
    const instance = mount({ items, type: "single", defaultValue: ["bold"] });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("role")).not.toBe("radiogroup");
    for (const button of buttons(root)) {
      expect(button.getAttribute("role")).not.toBe("radio");
      expect(button.hasAttribute("aria-checked")).toBe(false);
      expect(button.hasAttribute("aria-pressed")).toBe(true);
    }
  });
});

describe("toggle group api", () => {
  it("reports and toggles through the api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, type: "multiple", onValueChange });
    instance.api.toggle("bold");
    expect(instance.api.values()).toEqual(["bold"]);
    instance.api.toggle("bold");
    expect(instance.api.values()).toEqual([]);
    instance.api.toggle("missing");
    expect(onValueChange).toHaveBeenCalledTimes(2);
  });

  it("stops rendering after dispose", () => {
    const instance = mount({ items });
    const element = instance.element;
    instance.dispose();
    instance.update({ items, value: ["bold"] });
    settle();
    expect(pressedValues(element)).toEqual([]);
  });
});
describe("toggle group ids", () => {
  it("puts the id prop on the group, identically on two instances", () => {
    const a = mount({ items, id: "formatting" });
    const b = mount({ items, id: "formatting" });
    for (const instance of [a, b]) {
      expect(instance.element.id).toBe("formatting");
      // The buttons are addressed by data-value, not by id: the group's own id
      // is the only one the component owns.
      expect(instance.element.querySelectorAll("[id]")).toHaveLength(0);
      expect(buttons(instance.element).every((button) => !button.hasAttribute("id"))).toBe(true);
    }
  });

  it("generates no id when the host passes none, so nothing can collide", () => {
    const a = mount({ items });
    const b = mount({ items });
    for (const instance of [a, b]) {
      expect(instance.element.hasAttribute("id")).toBe(false);
      expect(instance.element.querySelectorAll("[id]")).toHaveLength(0);
    }
  });
});
