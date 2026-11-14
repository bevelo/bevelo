import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toolbar } from "../src/components/toolbar";
import type { ToolbarItem } from "../src/components/toolbar";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof toolbar>[0] = {}) {
  const instance = toolbar(options);
  document.body.append(instance.element);
  return instance;
}

const buttons = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button"),
];
const tabbable = (root: Element): HTMLElement[] =>
  buttons(root).filter((button) => button.getAttribute("tabindex") === "0");
const activeValue = (): string | undefined =>
  document.activeElement instanceof HTMLElement
    ? document.activeElement.dataset.value
    : undefined;

const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const pressActive = (root: Element, key: string): boolean => {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  return press(target, key);
};

const items: ToolbarItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

describe("toolbar rendering", () => {
  it("renders a labelled toolbar of buttons", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("toolbar");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("aria-label")).toBe("Toolbar");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    expect(buttons(root)).toHaveLength(3);
    expect(buttons(root).map((button) => button.getAttribute("role"))).toEqual([
      "button",
      "button",
      "button",
    ]);
    expect(buttons(root).map((button) => button.textContent)).toEqual([
      "Bold",
      "Italic",
      "Underline",
    ]);
    expect(buttons(root).map((button) => button.getAttribute("data-value"))).toEqual([
      "bold",
      "italic",
      "underline",
    ]);
    expect(buttons(root).every((button) => button.getAttribute("type") === "button")).toBe(true);
  });

  it("honours the label and a vertical orientation", () => {
    const instance = mount({ items, label: "Formatting", orientation: "vertical" });
    expect(instance.element.getAttribute("aria-label")).toBe("Formatting");
    expect(instance.element.getAttribute("aria-orientation")).toBe("vertical");
    expect(instance.element.getAttribute("data-orientation")).toBe("vertical");
  });

  it("renders an icon before the label", () => {
    const instance = mount({
      items: [
        {
          value: "star",
          label: "Favourite",
          icon: [{ tag: "span", attrs: { "data-icon": "star" }, children: ["*"] }],
        },
      ],
    });
    const button = buttons(instance.element)[0];
    expect(button?.textContent).toBe("*Favourite");
    expect(button?.querySelector("[data-icon]")).not.toBeNull();
  });

  it("puts exactly one item in the tab order", () => {
    const instance = mount({ items });
    expect(tabbable(instance.element)).toHaveLength(1);
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("bold");
    expect(buttons(instance.element).slice(1).every((b) => b.getAttribute("tabindex") === "-1")).toBe(
      true,
    );
  });

  it("renders an empty toolbar without a tab stop", () => {
    const instance = mount({ items: [] });
    expect(buttons(instance.element)).toHaveLength(0);
    expect(instance.element.getAttribute("aria-label")).toBe("Toolbar");
  });
});

describe("toolbar keyboard", () => {
  it("moves horizontally with the arrows and clamps at the ends", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(true);
    expect(activeValue()).toBe("italic");
    expect(tabbable(root)[0]?.dataset.value).toBe("italic");
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("underline");
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("underline");
    pressActive(root, "ArrowLeft");
    expect(activeValue()).toBe("italic");
    expect(pressActive(root, "ArrowDown")).toBe(false);
  });

  it("moves vertically when vertical, ignoring left and right", () => {
    const instance = mount({ items, orientation: "vertical" });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "ArrowDown")).toBe(true);
    expect(activeValue()).toBe("italic");
    pressActive(root, "ArrowUp");
    expect(activeValue()).toBe("bold");
    expect(pressActive(root, "ArrowRight")).toBe(false);
  });

  it("jumps to the ends with Home and End", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[1]?.focus();
    pressActive(root, "End");
    expect(activeValue()).toBe("underline");
    pressActive(root, "Home");
    expect(activeValue()).toBe("bold");
  });

  it("activates with Enter and Space", () => {
    const onAction = vi.fn();
    const instance = mount({ items, onAction });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("bold");
    pressActive(root, "ArrowRight");
    expect(pressActive(root, " ")).toBe(true);
    expect(onAction).toHaveBeenLastCalledWith("italic");
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it("does not throw when the host listens to nothing", () => {
    const instance = mount({ items });
    buttons(instance.element)[0]?.click();
    expect(press(buttons(instance.element)[0] as Element, "Enter")).toBe(true);
  });
});

describe("toolbar activation", () => {
  it("reports a click with the clicked value", () => {
    const onAction = vi.fn();
    const instance = mount({ items, onAction });
    buttons(instance.element)[1]?.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("italic");
  });

  it("reports each item's own value", () => {
    const onAction = vi.fn();
    const instance = mount({ items, onAction });
    for (const button of buttons(instance.element)) {
      button.click();
    }
    expect(onAction.mock.calls.map((call) => call[0])).toEqual(["bold", "italic", "underline"]);
  });

  it("skips a disabled item and refuses to activate it", () => {
    const onAction = vi.fn();
    const instance = mount({
      items: [{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic", disabled: true }, { value: "underline", label: "Underline" }],
      onAction,
    });
    const root = instance.element;
    const disabled = buttons(root)[1];
    expect(disabled?.getAttribute("aria-disabled")).toBe("true");
    expect(disabled?.getAttribute("data-disabled")).toBe("");
    expect(disabled?.hasAttribute("disabled")).toBe(true);
    expect(tabbable(root)[0]?.dataset.value).toBe("bold");

    buttons(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("underline");
    disabled?.click();
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("toolbar disabled group", () => {
  it("marks the group and its items disabled and leaves no tab stop", () => {
    const instance = mount({ items, disabled: true });
    const root = instance.element;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(buttons(root).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(buttons(root).every((button) => !button.hasAttribute("tabindex"))).toBe(true);
  });

  it("stops the engine and refuses every activation", () => {
    const onAction = vi.fn();
    const instance = mount({ items, disabled: true, onAction });
    const root = instance.element;
    const first = buttons(root)[0];
    first?.focus();
    expect(activeValue()).toBe(undefined);
    press(first as Element, "ArrowRight");
    expect(activeValue()).toBe(undefined);
    first?.click();
    press(first as Element, "Enter");
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("toolbar updates and lifecycle", () => {
  it("re-renders new items and gives the engine their tab stop", () => {
    const instance = mount({ items });
    const root = instance.element;
    instance.update({
      items: [{ value: "cut", label: "Cut" }, { value: "copy", label: "Copy" }],
    });
    settle();
    expect(buttons(root).map((button) => button.dataset.value)).toEqual(["cut", "copy"]);
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.dataset.value).toBe("cut");
    buttons(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("copy");
  });

  it("stops the engine when the group becomes disabled and restarts it when enabled", () => {
    const instance = mount({ items });
    const root = instance.element;
    instance.update({ items, disabled: true });
    settle();
    expect(buttons(root).every((button) => !button.hasAttribute("tabindex"))).toBe(true);
    instance.update({ items, disabled: false });
    settle();
    expect(tabbable(root)).toHaveLength(1);
    buttons(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("italic");
  });

  it("follows an orientation change", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[0]?.focus();
    instance.update({ items, orientation: "vertical" });
    settle();
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    pressActive(root, "ArrowDown");
    expect(activeValue()).toBe("italic");
  });

  it("moves focus through the api", () => {
    const instance = mount({ items });
    instance.api.focusItem("underline");
    expect(activeValue()).toBe("underline");
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("underline");
    instance.api.focusItem("missing");
    expect(activeValue()).toBe("underline");
  });

  it("stops handling keys after dispose", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[0]?.focus();
    instance.dispose();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("bold");
    instance.update({ items });
    settle();
    expect(buttons(root)).toHaveLength(3);
  });
});
