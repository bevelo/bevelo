// The Solid menubar on the headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Menubar, createMenubarController } from "../src/menubar";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const items = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

const barOf = (view: HTMLDivElement): HTMLElement => view.firstElementChild as HTMLElement;
const buttons = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];
const tabbable = (root: HTMLElement): HTMLElement[] =>
  buttons(root).filter((button) => button.getAttribute("tabindex") === "0");
const byValue = (root: HTMLElement, value: string): HTMLElement | undefined =>
  buttons(root).find((button) => button.dataset["value"] === value);

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("Solid Menubar", () => {
  it("renders the bar and one menuitem per item", () => {
    const view = renderView(() => <Menubar items={items} />);
    const bar = barOf(view);
    expect(bar.tagName).toBe("DIV");
    expect(bar.getAttribute("role")).toBe("menubar");
    expect(bar.getAttribute("data-slot")).toBe("menubar");
    expect(bar.getAttribute("data-part")).toBe("menubar");
    expect(bar.getAttribute("aria-label")).toBe("Menubar");
    expect(bar.getAttribute("data-count")).toBe("3");
    expect(buttons(bar).map((button) => button.textContent)).toEqual(["File", "Edit", "View"]);
    for (const button of buttons(bar)) {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-haspopup")).toBe("menu");
      expect(button.getAttribute("data-part")).toBe("menu-trigger");
    }
  });

  it("starts with exactly one item in the tab order", () => {
    const view = renderView(() => <Menubar items={items} />);
    const bar = barOf(view);
    expect(tabbable(bar)).toHaveLength(1);
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("file");
  });

  it("reflects expanded and re-renders when it changes", () => {
    const [expanded, setExpanded] = createSignal("");
    const view = renderView(() => <Menubar items={items} expanded={expanded()} />);
    const bar = barOf(view);
    expect(byValue(bar, "edit")?.getAttribute("aria-expanded")).toBe("false");
    setExpanded("edit");
    expect(byValue(bar, "edit")?.getAttribute("aria-expanded")).toBe("true");
    expect(byValue(bar, "edit")?.getAttribute("data-state")).toBe("open");
  });

  it("reports a click, Enter, Space and Escape", () => {
    const onMenuOpen = vi.fn();
    const onMenuClose = vi.fn();
    const view = renderView(() => (
      <Menubar items={items} onMenuOpen={onMenuOpen} onMenuClose={onMenuClose} />
    ));
    const bar = barOf(view);
    byValue(bar, "view")?.click();
    expect(onMenuOpen).toHaveBeenLastCalledWith("view");

    byValue(bar, "file")?.focus();
    expect(press(byValue(bar, "file") as HTMLElement, "Enter").defaultPrevented).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("file");
    expect(press(byValue(bar, "edit") as HTMLElement, " ").defaultPrevented).toBe(true);
    expect(onMenuOpen).toHaveBeenLastCalledWith("edit");

    expect(press(bar, "Escape").defaultPrevented).toBe(true);
    expect(onMenuClose).toHaveBeenCalledTimes(1);
  });

  it("moves DOM focus and the tab stop with the arrows, wrapping", () => {
    const view = renderView(() => <Menubar items={items} />);
    const bar = barOf(view);
    byValue(bar, "file")?.focus();

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "edit"));
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("edit");

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "file"));
    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(byValue(bar, "view"));
  });

  it("jumps to the ends with Home and End", () => {
    const view = renderView(() => <Menubar items={items} />);
    const bar = barOf(view);
    byValue(bar, "edit")?.focus();
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(byValue(bar, "file"));
  });

  it("skips a disabled item and refuses to open it", () => {
    const onMenuOpen = vi.fn();
    const view = renderView(() => (
      <Menubar
        items={[
          { value: "file", label: "File" },
          { value: "edit", label: "Edit", disabled: true },
          { value: "view", label: "View" },
        ]}
        onMenuOpen={onMenuOpen}
      />
    ));
    const bar = barOf(view);
    const disabled = byValue(bar, "edit") as HTMLElement;
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    expect(disabled.hasAttribute("disabled")).toBe(true);
    expect(disabled.getAttribute("tabindex")).toBe("-1");

    byValue(bar, "file")?.focus();
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "view"));

    disabled.click();
    expect(onMenuOpen).not.toHaveBeenCalled();
  });

  it("follows new items and keeps the tab stop on an item that exists", () => {
    const [items2, setItems] = createSignal(items);
    const view = renderView(() => <Menubar items={items2()} />);
    const bar = barOf(view);
    setItems([{ value: "help", label: "Help" }]);
    expect(buttons(bar).map((button) => button.textContent)).toEqual(["Help"]);
    expect(tabbable(bar)).toHaveLength(1);
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("help");
  });

  it("hands the element to a render function, keeping the kit's attributes and children", () => {
    const view = renderView(() => (
      <Menubar
        items={items}
        render={(props) => <section {...props} data-host="bar" />}
      />
    ));
    const root = barOf(view);
    expect(root.tagName).toBe("SECTION");
    expect(root.getAttribute("role")).toBe("menubar");
    expect(root.getAttribute("data-host")).toBe("bar");
    expect(root.querySelectorAll('[role="menuitem"]')).toHaveLength(3);
    expect(tabbable(root)).toHaveLength(1);
  });

  it("moves focus through the controller and hands ref the bar", () => {
    const controller = createMenubarController();
    let root: HTMLElement | undefined;
    const view = renderView(() => (
      <Menubar
        items={items}
        controller={controller}
        ref={(element) => {
          root = element;
        }}
      />
    ));
    const bar = barOf(view);
    expect(root).toBe(bar);
    controller.focusItem("view");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("view");
  });

  it("puts the host's channels on the bar", () => {
    const view = renderView(() => (
      <Menubar items={items} class="host-bar" data-testid="bar" aria-label="Main" />
    ));
    const bar = barOf(view);
    expect(bar.className).toBe("host-bar");
    expect(bar.getAttribute("data-testid")).toBe("bar");
    expect(bar.getAttribute("aria-label")).toBe("Main");
  });
});
