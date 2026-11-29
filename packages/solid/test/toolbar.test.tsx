// The Solid toolbar on the headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { ToolbarItem } from "@ui-kit/core";
import { Toolbar, createToolbarController } from "../src/toolbar";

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

const items: ToolbarItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { kind: "separator", value: "gap" },
  { kind: "link", value: "docs", label: "Docs", href: "/docs" },
];

const rootOf = (view: HTMLDivElement): HTMLElement => view.firstElementChild as HTMLElement;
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
  target.dispatchEvent(event);
  return event;
}

describe("Solid Toolbar", () => {
  it("renders the toolbar with every entry kind", () => {
    const view = renderView(() => <Toolbar items={items} />);
    const root = rootOf(view);
    expect(root.getAttribute("role")).toBe("toolbar");
    expect(root.getAttribute("data-slot")).toBe("toolbar");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("aria-label")).toBe("Toolbar");
    expect(root.getAttribute("data-count")).toBe("3");
    expect(buttons(root).map((button) => button.textContent)).toEqual(["Bold", "Italic"]);

    const separator = root.querySelector('[data-part="separator"]');
    expect(separator?.getAttribute("role")).toBe("separator");
    expect(separator?.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator?.getAttribute("data-slot")).toBe("toolbar-separator");

    const link = byValue(root, "docs");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/docs");
    expect(link?.getAttribute("aria-label")).toBe("Docs");
  });

  it("starts with exactly one entry in the tab order", () => {
    const view = renderView(() => <Toolbar items={items} />);
    const root = rootOf(view);
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("bold");
  });

  it("reports a click and the older onAction name", () => {
    const onClick = vi.fn();
    const view = renderView(() => <Toolbar items={items} onClick={onClick} />);
    const root = rootOf(view);
    byValue(root, "italic")?.click();
    expect(onClick).toHaveBeenLastCalledWith("italic");

    const aliasOnly = vi.fn();
    const aliased = renderView(() => <Toolbar items={items} onAction={aliasOnly} />);
    byValue(rootOf(aliased), "bold")?.click();
    expect(aliasOnly).toHaveBeenLastCalledWith("bold");
    view.remove();
  });

  it("activates with Enter and Space, but a link keeps its own Enter", () => {
    const onClick = vi.fn();
    const view = renderView(() => <Toolbar items={items} onClick={onClick} />);
    const root = rootOf(view);
    byValue(root, "bold")?.focus();
    expect(press(document.activeElement as Element, "Enter").defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenLastCalledWith("bold");
    expect(press(document.activeElement as Element, " ").defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenLastCalledWith("bold");

    byValue(root, "docs")?.focus();
    expect(press(document.activeElement as Element, "Enter").defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("moves DOM focus with the arrows and jumps with Home/End", () => {
    const view = renderView(() => <Toolbar items={items} />);
    const root = rootOf(view);
    byValue(root, "bold")?.focus();

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "italic"));
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("italic");

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "docs"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(byValue(root, "bold"));
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(byValue(root, "docs"));
  });

  it("follows the live reading direction for horizontal arrows", () => {
    const view = renderView(() => <Toolbar items={items} />);
    const root = rootOf(view);
    root.style.direction = "rtl";
    byValue(root, "bold")?.focus();

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(byValue(root, "italic"));

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));

    root.style.direction = "ltr";
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "italic"));
  });

  it("moves vertically when vertical", () => {
    const view = renderView(() => <Toolbar items={items} orientation="vertical" />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    byValue(root, "bold")?.focus();
    press(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement).toBe(byValue(root, "italic"));
  });

  it("renders a disabled group and disables its entries", () => {
    const view = renderView(() => (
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
      />
    ));
    const root = rootOf(view);
    const group = root.querySelector('[data-part="group"]');
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("aria-label")).toBe("Format");
    expect(group?.getAttribute("data-disabled")).toBe("");
    const bold = byValue(root, "bold") as HTMLElement;
    expect(bold.hasAttribute("disabled")).toBe(true);
    expect(bold.getAttribute("tabindex")).toBe("-1");
    expect(byValue(root, "italic")?.getAttribute("tabindex")).toBe("0");
  });

  it("renders a text field and reports typing", () => {
    const onInput = vi.fn();
    const view = renderView(() => (
      <Toolbar
        items={[
          { kind: "input", value: "search", label: "Search", text: "ab", onInput },
          { value: "bold", label: "Bold" },
        ]}
      />
    ));
    const root = rootOf(view);
    const input = byValue(root, "search") as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.getAttribute("aria-label")).toBe("Search");
    expect(input.value).toBe("ab");
    expect(input.getAttribute("tabindex")).toBe("0");

    input.value = "abc";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onInput).toHaveBeenLastCalledWith("abc");

    press(input, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));
  });

  it("renders an icon before the label", () => {
    const view = renderView(() => (
      <Toolbar
        items={[
          {
            value: "star",
            label: "Favourite",
            icon: [{ tag: "span", attrs: { "data-icon": "star" }, children: ["*"] }],
          },
        ]}
      />
    ));
    const button = buttons(rootOf(view))[0];
    expect(button?.textContent).toBe("*Favourite");
    expect(button?.querySelector("[data-icon]")).not.toBeNull();
  });

  it("disables every entry when the toolbar is disabled", () => {
    const [disabled, setDisabled] = createSignal(false);
    const view = renderView(() => <Toolbar items={items} disabled={disabled()} />);
    const root = rootOf(view);
    expect(tabbable(root)).toHaveLength(1);
    setDisabled(true);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(buttons(root).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(tabbable(root)).toHaveLength(0);
  });

  it("moves focus through the controller and hands ref the toolbar", () => {
    const toolbar = createToolbarController();
    let element: HTMLElement | undefined;
    const view = renderView(() => (
      <Toolbar
        items={items}
        controller={toolbar}
        ref={(node) => {
          element = node;
        }}
      />
    ));
    const root = rootOf(view);
    expect(element).toBe(root);
    toolbar.focusItem("docs");
    expect(document.activeElement).toBe(byValue(root, "docs"));
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("docs");
  });

  it("puts the host's channels on the toolbar", () => {
    const view = renderView(() => (
      <Toolbar items={items} class="host-tools" data-testid="tools" />
    ));
    const root = rootOf(view);
    expect(root.className).toBe("host-tools");
    expect(root.getAttribute("data-testid")).toBe("tools");
  });
});
