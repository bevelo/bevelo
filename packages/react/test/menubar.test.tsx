// The menubar on the headless path: the primitive owns the roving tab stop and
// the reported intent; React owns every element.

import { act, createElement, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Menubar, createMenubarController } from "../src/menubar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const items = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

const buttons = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];
const tabbable = (root: HTMLElement): HTMLElement[] =>
  buttons(root).filter((button) => button.getAttribute("tabindex") === "0");
const byValue = (root: HTMLElement, value: string): HTMLElement | undefined =>
  buttons(root).find((button) => button.dataset["value"] === value);

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("Menubar", () => {
  it("renders the bar itself, not a container, with one menuitem per item", () => {
    const view = render(<Menubar items={items} />);
    const bar = view.container.firstElementChild;
    expect(bar?.tagName).toBe("DIV");
    expect(bar?.getAttribute("role")).toBe("menubar");
    expect(bar?.getAttribute("data-slot")).toBe("menubar");
    expect(bar?.getAttribute("data-part")).toBe("menubar");
    expect(bar?.getAttribute("aria-label")).toBe("Menubar");
    expect(bar?.getAttribute("data-orientation")).toBe("horizontal");
    expect(bar?.getAttribute("data-count")).toBe("3");
    expect(buttons(bar as HTMLElement).map((button) => button.textContent)).toEqual([
      "File",
      "Edit",
      "View",
    ]);
    for (const button of buttons(bar as HTMLElement)) {
      expect(button.tagName).toBe("BUTTON");
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-haspopup")).toBe("menu");
      expect(button.getAttribute("data-part")).toBe("menu-trigger");
    }
    view.unmount();
  });

  it("starts with exactly one item in the tab order", () => {
    const view = render(<Menubar items={items} />);
    const bar = view.container.firstElementChild as HTMLElement;
    expect(tabbable(bar)).toHaveLength(1);
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("file");
    view.unmount();
  });

  it("reflects expanded through aria-expanded and data-state", () => {
    const view = render(<Menubar items={items} expanded="edit" />);
    const bar = view.container.firstElementChild as HTMLElement;
    expect(byValue(bar, "edit")?.getAttribute("aria-expanded")).toBe("true");
    expect(byValue(bar, "edit")?.getAttribute("data-state")).toBe("open");
    expect(byValue(bar, "file")?.getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("reports a click, Enter, Space and Escape", () => {
    const onMenuOpen = vi.fn();
    const onMenuClose = vi.fn();
    const view = render(
      <Menubar items={items} onMenuOpen={onMenuOpen} onMenuClose={onMenuClose} />,
    );
    const bar = view.container.firstElementChild as HTMLElement;
    act(() => byValue(bar, "view")?.click());
    expect(onMenuOpen).toHaveBeenLastCalledWith("view");

    act(() => byValue(bar, "file")?.focus());
    expect(press(byValue(bar, "file") as HTMLElement, "Enter").defaultPrevented).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("file");
    expect(press(byValue(bar, "edit") as HTMLElement, " ").defaultPrevented).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("edit");

    expect(press(bar, "Escape").defaultPrevented).toBe(true);
    expect(onMenuClose).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("moves DOM focus and the tab stop with the arrows, wrapping", () => {
    const view = render(<Menubar items={items} />);
    const bar = view.container.firstElementChild as HTMLElement;
    act(() => byValue(bar, "file")?.focus());

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "edit"));
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("edit");

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "view"));

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "file"));

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    view.unmount();
  });

  it("jumps to the ends with Home and End", () => {
    const view = render(<Menubar items={items} />);
    const bar = view.container.firstElementChild as HTMLElement;
    act(() => byValue(bar, "edit")?.focus());
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(byValue(bar, "file"));
    view.unmount();
  });

  it("skips a disabled item and refuses to open it", () => {
    const onMenuOpen = vi.fn();
    const view = render(
      <Menubar
        items={[
          { value: "file", label: "File" },
          { value: "edit", label: "Edit", disabled: true },
          { value: "view", label: "View" },
        ]}
        onMenuOpen={onMenuOpen}
      />,
    );
    const bar = view.container.firstElementChild as HTMLElement;
    const disabled = byValue(bar, "edit") as HTMLElement;
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    expect(disabled.hasAttribute("disabled")).toBe(true);
    expect(disabled.getAttribute("tabindex")).toBe("-1");

    act(() => byValue(bar, "file")?.focus());
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "view"));

    act(() => disabled.click());
    expect(onMenuOpen).not.toHaveBeenCalled();
    view.unmount();
  });

  it("moves focus through the controller's api, and hands ref the bar", () => {
    const controller = createMenubarController();
    const ref = createRef<HTMLElement>();
    const view = render(<Menubar ref={ref} controller={controller} items={items} />);
    const bar = view.container.firstElementChild as HTMLElement;
    expect(ref.current).toBe(bar);

    act(() => controller.focusItem("view"));
    expect(document.activeElement).toBe(byValue(bar, "view"));
    expect(controller.activeValue).toBe("view");
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("view");
    view.unmount();
    expect(ref.current).toBeNull();
  });

  it("puts the host's channels on the bar", () => {
    const view = render(
      <Menubar items={items} className="host-bar" data-testid="bar" aria-label="Main" />,
    );
    const bar = view.container.firstElementChild as HTMLElement;
    expect(bar.className).toBe("host-bar");
    expect(bar.getAttribute("data-testid")).toBe("bar");
    // The host's aria-label wins over the primitive's default, as mergeProps
    // gives the host the last word.
    expect(bar.getAttribute("aria-label")).toBe("Main");
    view.unmount();
  });

  it("hands the element to a render function, keeping the kit's attributes and children", () => {
    const view = render(
      <Menubar
        items={items}
        render={(props) =>
          createElement("section", { ...props, "data-host": "bar" })
        }
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("role")).toBe("menubar");
    expect(root.getAttribute("data-host")).toBe("bar");
    expect(root.querySelectorAll('[role="menuitem"]')).toHaveLength(3);
    expect(tabbable(root)).toHaveLength(1);
    view.unmount();
  });

  it("re-renders new items and their expanded state", () => {
    const view = render(<Menubar items={items} />);
    const bar = view.container.firstElementChild as HTMLElement;
    view.rerender(<Menubar items={[{ value: "help", label: "Help" }]} expanded="help" />);
    expect(buttons(bar).map((button) => button.textContent)).toEqual(["Help"]);
    expect(byValue(bar, "help")?.getAttribute("aria-expanded")).toBe("true");
    expect(tabbable(bar)).toHaveLength(1);
    view.unmount();
  });
});
