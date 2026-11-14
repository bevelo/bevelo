import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { menubar } from "../src/components/menubar";
import type { MenubarItem } from "../src/components/menubar";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof menubar>[0] = {}) {
  const instance = menubar(options);
  document.body.append(instance.element);
  return instance;
}

const buttons = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[role=menuitem]"),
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

const items: MenubarItem[] = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

describe("menubar rendering", () => {
  it("renders a labelled menubar of menuitems", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("menubar");
    expect(root.getAttribute("aria-label")).toBe("Menubar");
    expect(buttons(root)).toHaveLength(3);
    expect(buttons(root).map((button) => button.getAttribute("role"))).toEqual([
      "menuitem",
      "menuitem",
      "menuitem",
    ]);
    expect(buttons(root).map((button) => button.textContent)).toEqual(["File", "Edit", "View"]);
    expect(buttons(root).map((button) => button.getAttribute("data-value"))).toEqual([
      "file",
      "edit",
      "view",
    ]);
  });

  it("marks every item as opening a menu, closed by default", () => {
    const instance = mount({ items });
    for (const button of buttons(instance.element)) {
      expect(button.getAttribute("aria-haspopup")).toBe("menu");
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(button.getAttribute("data-state")).toBe("closed");
    }
  });

  it("reflects the host's open menu through expanded", () => {
    const instance = mount({ items, expanded: "edit" });
    const [file, edit, view] = buttons(instance.element);
    expect(edit?.getAttribute("aria-expanded")).toBe("true");
    expect(edit?.getAttribute("data-state")).toBe("open");
    expect(file?.getAttribute("aria-expanded")).toBe("false");
    expect(view?.getAttribute("aria-expanded")).toBe("false");
  });

  it("honours a custom label", () => {
    const instance = mount({ items, label: "Main" });
    expect(instance.element.getAttribute("aria-label")).toBe("Main");
  });

  it("puts exactly one item in the tab order", () => {
    const instance = mount({ items });
    expect(tabbable(instance.element)).toHaveLength(1);
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("file");
  });
});

describe("menubar keyboard", () => {
  it("moves horizontally with the arrows and wraps at the ends", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(true);
    expect(activeValue()).toBe("edit");
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("view");
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("file");
    pressActive(root, "ArrowLeft");
    expect(activeValue()).toBe("view");
  });

  it("jumps to the ends with Home and End", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[1]?.focus();
    pressActive(root, "End");
    expect(activeValue()).toBe("view");
    pressActive(root, "Home");
    expect(activeValue()).toBe("file");
  });

  it("opens with Enter and Space and reports the value", () => {
    const onMenuOpen = vi.fn();
    const instance = mount({ items, onMenuOpen });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("file");
    pressActive(root, "ArrowRight");
    expect(pressActive(root, " ")).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("edit");
    expect(onMenuOpen).toHaveBeenCalledTimes(2);
  });

  it("reports a click as an open request", () => {
    const onMenuOpen = vi.fn();
    const instance = mount({ items, onMenuOpen });
    buttons(instance.element)[2]?.click();
    expect(onMenuOpen).toHaveBeenCalledTimes(1);
    expect(onMenuOpen).toHaveBeenCalledWith("view");
  });

  it("reports Escape as a close request", () => {
    const onMenuClose = vi.fn();
    const instance = mount({ items, expanded: "file", onMenuClose });
    const root = instance.element;
    buttons(root)[0]?.focus();
    expect(pressActive(root, "Escape")).toBe(true);
    expect(onMenuClose).toHaveBeenCalledTimes(1);
    pressActive(root, "Escape");
    expect(onMenuClose).toHaveBeenCalledTimes(2);
  });

  it("skips a disabled item while moving and refuses to open it", () => {
    const onMenuOpen = vi.fn();
    const instance = mount({
      items: [
        { value: "file", label: "File" },
        { value: "edit", label: "Edit", disabled: true },
        { value: "view", label: "View" },
      ],
      onMenuOpen,
    });
    const root = instance.element;
    const disabled = buttons(root)[1];
    expect(disabled?.getAttribute("aria-disabled")).toBe("true");
    expect(disabled?.getAttribute("data-disabled")).toBe("");
    buttons(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("view");
    disabled?.click();
    press(disabled as Element, "Enter");
    expect(onMenuOpen).not.toHaveBeenCalled();
  });

  it("does not throw when the host listens to nothing", () => {
    const instance = mount({ items });
    buttons(instance.element)[0]?.click();
    press(instance.element, "Escape");
    expect(buttons(instance.element)).toHaveLength(3);
  });
});

describe("menubar updates and lifecycle", () => {
  it("re-renders items and their expanded state", () => {
    const instance = mount({ items });
    const root = instance.element;
    instance.update({
      items: [{ value: "help", label: "Help" }],
      expanded: "help",
    });
    settle();
    expect(buttons(root)).toHaveLength(1);
    expect(buttons(root)[0]?.getAttribute("aria-expanded")).toBe("true");
    expect(tabbable(root)).toHaveLength(1);
  });

  it("follows the expanded prop from closed to open", () => {
    const instance = mount({ items });
    const root = instance.element;
    expect(buttons(root)[0]?.getAttribute("aria-expanded")).toBe("false");
    instance.update({ items, expanded: "file" });
    settle();
    expect(buttons(root)[0]?.getAttribute("aria-expanded")).toBe("true");
  });

  it("moves focus through the api", () => {
    const instance = mount({ items });
    instance.api.focusItem("view");
    expect(activeValue()).toBe("view");
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("view");
  });

  it("stops handling keys after dispose", () => {
    const instance = mount({ items });
    const root = instance.element;
    buttons(root)[0]?.focus();
    instance.dispose();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("file");
  });
});
