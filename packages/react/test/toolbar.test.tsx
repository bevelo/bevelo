// The toolbar on the headless path: the primitive owns the tab stop, the
// disabled inheritance and the activation report; React owns the tree.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ToolbarItem } from "@bevelo/core";
import { Toolbar, createToolbarController } from "../src/toolbar";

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

const items: ToolbarItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { kind: "separator", value: "gap" },
  { kind: "link", value: "docs", label: "Docs", href: "/docs" },
];

const rootOf = (view: { container: HTMLDivElement }): HTMLElement =>
  view.container.firstElementChild as HTMLElement;
const buttons = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-part="button"]'),
];
const tabbable = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[tabindex="0"]'),
];
const byValue = (root: HTMLElement, value: string): HTMLElement | undefined =>
  root.querySelector<HTMLElement>('[data-value="' + value + '"]') ?? undefined;

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("Toolbar", () => {
  it("renders the toolbar itself with every entry kind", () => {
    const view = render(<Toolbar items={items} />);
    const root = rootOf(view);
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("toolbar");
    expect(root.getAttribute("data-slot")).toBe("toolbar");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("aria-label")).toBe("Toolbar");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-count")).toBe("3");

    expect(buttons(root).map((button) => button.textContent)).toEqual(["Bold", "Italic"]);
    expect(buttons(root).every((button) => button.getAttribute("type") === "button")).toBe(true);

    const separator = root.querySelector('[data-part="separator"]');
    expect(separator?.getAttribute("role")).toBe("separator");
    expect(separator?.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator?.getAttribute("data-slot")).toBe("toolbar-separator");

    const link = byValue(root, "docs");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/docs");
    expect(link?.getAttribute("role")).toBe("link");
    expect(link?.getAttribute("aria-label")).toBe("Docs");
    view.unmount();
  });

  it("starts with exactly one entry in the tab order", () => {
    const view = render(<Toolbar items={items} />);
    const root = rootOf(view);
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("bold");
    expect(byValue(root, "italic")?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("reports a click, and the older onAction name too", () => {
    const onClick = vi.fn();
    const onAction = vi.fn();
    const view = render(<Toolbar items={items} onClick={onClick} onAction={onAction} />);
    const root = rootOf(view);
    act(() => byValue(root, "italic")?.click());
    expect(onClick).toHaveBeenLastCalledWith("italic");
    // Both names were given: the canonical wins and the gesture is one call.
    expect(onAction).not.toHaveBeenCalled();

    const aliasOnly = vi.fn();
    const aliased = render(<Toolbar items={items} onAction={aliasOnly} />);
    act(() => byValue(rootOf(aliased), "bold")?.click());
    expect(aliasOnly).toHaveBeenLastCalledWith("bold");
    view.unmount();
    aliased.unmount();
  });

  it("activates with Enter and Space, but a link keeps its own Enter", () => {
    const onClick = vi.fn();
    const view = render(<Toolbar items={items} onClick={onClick} />);
    const root = rootOf(view);
    act(() => byValue(root, "bold")?.focus());
    expect(press(document.activeElement as Element, "Enter").defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenLastCalledWith("bold");
    expect(press(document.activeElement as Element, " ").defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenLastCalledWith("bold");

    act(() => byValue(root, "docs")?.focus());
    const linkEnter = press(document.activeElement as Element, "Enter");
    expect(linkEnter.defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("moves DOM focus with the arrows and jumps with Home/End", () => {
    const view = render(<Toolbar items={items} />);
    const root = rootOf(view);
    act(() => byValue(root, "bold")?.focus());

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "italic"));
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("italic");

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "docs"));

    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(byValue(root, "docs"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(byValue(root, "bold"));
    view.unmount();
  });

  it("follows the live reading direction for horizontal arrows", () => {
    const view = render(<Toolbar items={items} />);
    const root = rootOf(view);
    root.style.direction = "rtl";
    act(() => byValue(root, "bold")?.focus());

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(byValue(root, "italic"));

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));

    root.style.direction = "ltr";
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "italic"));
    view.unmount();
  });

  it("moves vertically when vertical", () => {
    const view = render(<Toolbar items={items} orientation="vertical" />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    act(() => byValue(root, "bold")?.focus());
    press(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement).toBe(byValue(root, "italic"));
    view.unmount();
  });

  it("renders a disabled group, disables its entries and leaves no tab stop in it", () => {
    const view = render(
      <Toolbar
        items={[
          {
            kind: "group",
            value: "format",
            label: "Format",
            disabled: true,
            items: [{ value: "bold", label: "Bold" }],
          },
          { value: "italic", label: "Italic" },
        ]}
      />,
    );
    const root = rootOf(view);
    const group = root.querySelector('[data-part="group"]');
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("aria-label")).toBe("Format");
    expect(group?.getAttribute("data-disabled")).toBe("");
    const bold = byValue(root, "bold") as HTMLElement;
    expect(bold.hasAttribute("disabled")).toBe(true);
    expect(bold.getAttribute("aria-disabled")).toBe("true");
    expect(bold.getAttribute("tabindex")).toBe("-1");
    expect(byValue(root, "italic")?.getAttribute("tabindex")).toBe("0");
    view.unmount();
  });

  it("renders a text field as a roving entry and reports typing", () => {
    const onInput = vi.fn();
    const view = render(
      <Toolbar
        items={[
          { kind: "input", value: "search", label: "Search", text: "ab", onInput },
          { value: "bold", label: "Bold" },
        ]}
      />,
    );
    const root = rootOf(view);
    const input = byValue(root, "search") as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.getAttribute("aria-label")).toBe("Search");
    expect(input.value).toBe("ab");
    expect(input.getAttribute("tabindex")).toBe("0");

    act(() => {
      input.value = "abc";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onInput).toHaveBeenLastCalledWith("abc");

    // Arrows still move the tab stop off the field.
    press(input, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));
    view.unmount();
  });

  it("renders an icon before the label", () => {
    const view = render(
      <Toolbar
        items={[
          {
            value: "star",
            label: "Favourite",
            icon: [{ tag: "span", attrs: { "data-icon": "star" }, children: ["*"] }],
          },
        ]}
      />,
    );
    const button = buttons(rootOf(view))[0];
    expect(button?.textContent).toBe("*Favourite");
    expect(button?.querySelector("[data-icon]")).not.toBeNull();
    view.unmount();
  });

  it("disables every entry and removes the tab stop when the toolbar is disabled", () => {
    const view = render(<Toolbar items={items} disabled />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.getAttribute("data-disabled")).toBe("");
    expect(buttons(root).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(tabbable(root)).toHaveLength(0);
    view.unmount();
  });

  it("moves focus through the controller", () => {
    const ref = createRef<HTMLElement>();
    const toolbar = createToolbarController();
    const view = render(<Toolbar ref={ref} controller={toolbar} items={items} />);
    const root = rootOf(view);
    expect(ref.current).toBe(root);
    act(() => toolbar.focusItem("docs"));
    expect(document.activeElement).toBe(byValue(root, "docs"));
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("docs");
    view.unmount();
  });

  it("follows new items and the disabled flag", () => {
    const view = render(<Toolbar items={items} />);
    const root = rootOf(view);
    view.rerender(<Toolbar items={[{ value: "cut", label: "Cut" }]} />);
    expect(buttons(root).map((button) => button.textContent)).toEqual(["Cut"]);
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("cut");

    view.rerender(<Toolbar items={[{ value: "cut", label: "Cut" }]} disabled />);
    expect(tabbable(root)).toHaveLength(0);
    view.unmount();
  });
});
