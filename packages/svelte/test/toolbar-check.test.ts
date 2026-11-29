// The toolbar's roving tab stop in svelte: the item parts can render without
// bindings, but arrows, Home/End, direction, and input escape all live in the
// root binding. This suite fails if the template stops attaching that action.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Toolbar from "../src/toolbar.svelte";
import type { ToolbarItem } from "@ui-kit/core";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  return target;
}

function mountToolbar(props: Record<string, unknown>): HTMLDivElement {
  const target = host();
  apps.push(mount(Toolbar, { target, props }) as never);
  flushSync();
  return target;
}

const items: ToolbarItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { kind: "separator", value: "gap" },
  { kind: "link", value: "docs", label: "Docs", href: "/docs" },
];

const rootOf = (view: HTMLDivElement): HTMLElement => view.firstElementChild as HTMLElement;
const byValue = (root: HTMLElement, value: string): HTMLElement | undefined =>
  root.querySelector<HTMLElement>(`[data-value="${value}"]`) ?? undefined;
const tabbable = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[tabindex="0"]'),
];

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  flushSync();
  return event;
}

describe("svelte toolbar", () => {
  it("renders every entry kind with exactly one tab stop", () => {
    const view = mountToolbar({ items });
    const root = rootOf(view);
    expect(root.getAttribute("role")).toBe("toolbar");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-count")).toBe("3");
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.getAttribute("data-value")).toBe("bold");

    const separator = root.querySelector('[data-part="separator"]');
    expect(separator?.getAttribute("role")).toBe("separator");
    expect(separator?.getAttribute("aria-orientation")).toBe("vertical");

    const link = byValue(root, "docs");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/docs");
  });

  it("moves DOM focus with arrows and jumps with Home/End", () => {
    const view = mountToolbar({ items });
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
    const view = mountToolbar({ items });
    const root = rootOf(view);
    root.style.direction = "rtl";
    byValue(root, "bold")?.focus();

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(byValue(root, "italic"));

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));
  });

  it("moves vertically when vertical", () => {
    const view = mountToolbar({ items, orientation: "vertical" });
    const root = rootOf(view);
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    byValue(root, "bold")?.focus();
    press(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement).toBe(byValue(root, "italic"));
  });

  it("activates buttons with Enter and Space but leaves link Enter alone", () => {
    const onClick = vi.fn();
    const view = mountToolbar({ items, onClick });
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

  it("renders a disabled group and keeps its entries out of the tab order", () => {
    const view = mountToolbar({
      items: [
        {
          kind: "group",
          value: "format",
          label: "Format",
          disabled: true,
          items: [{ value: "bold", label: "Bold" }],
        },
        { value: "italic", label: "Italic" },
      ],
    });
    const root = rootOf(view);
    const group = root.querySelector('[data-part="group"]');
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("data-disabled")).toBe("");
    expect((byValue(root, "bold") as HTMLElement).hasAttribute("disabled")).toBe(true);
    expect(byValue(root, "bold")?.getAttribute("tabindex")).toBe("-1");
    expect(byValue(root, "italic")?.getAttribute("tabindex")).toBe("0");
  });

  it("renders an input entry, reports typing, and arrows out of the field", () => {
    const onInput = vi.fn();
    const view = mountToolbar({
      items: [
        { kind: "input", value: "search", label: "Search", text: "ab", onInput },
        { value: "bold", label: "Bold" },
      ],
    });
    const root = rootOf(view);
    const input = byValue(root, "search") as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.value).toBe("ab");

    input.value = "abc";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(onInput).toHaveBeenLastCalledWith("abc");

    input.focus();
    press(input, "ArrowRight");
    expect(document.activeElement).toBe(byValue(root, "bold"));
  });

  it("puts host attributes on the toolbar root", () => {
    const view = mountToolbar({ items, class: "host-tools", "data-testid": "tools" });
    const root = rootOf(view);
    expect(root.className).toBe("host-tools");
    expect(root.getAttribute("data-testid")).toBe("tools");
  });
});
