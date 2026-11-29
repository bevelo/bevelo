// The menubar's roving keyboard contract in svelte. The buttons can render
// from part props alone; moving DOM focus, wrapping, skipping disabled items,
// and Escape all depend on the root binding.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Menubar from "../src/menubar.svelte";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountMenubar(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Menubar, { target, props }) as never);
  flushSync();
  return target;
}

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
  flushSync();
  return event;
}

describe("svelte menubar", () => {
  it("renders the bar and one menuitem per item", () => {
    const view = mountMenubar({ items });
    const bar = barOf(view);
    expect(bar.getAttribute("role")).toBe("menubar");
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
    const view = mountMenubar({ items });
    const bar = barOf(view);
    expect(tabbable(bar)).toHaveLength(1);
    expect(tabbable(bar)[0]?.dataset["value"]).toBe("file");
  });

  it("reports click, Enter, Space, and Escape", () => {
    const onMenuOpen = vi.fn();
    const onMenuClose = vi.fn();
    const view = mountMenubar({ items, onMenuOpen, onMenuClose });
    const bar = barOf(view);
    byValue(bar, "view")?.click();
    flushSync();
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
    const view = mountMenubar({ items });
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
    const view = mountMenubar({ items });
    const bar = barOf(view);
    byValue(bar, "edit")?.focus();
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(byValue(bar, "view"));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(byValue(bar, "file"));
  });

  it("skips a disabled item and refuses to open it", () => {
    const onMenuOpen = vi.fn();
    const view = mountMenubar({
      items: [
        { value: "file", label: "File" },
        { value: "edit", label: "Edit", disabled: true },
        { value: "view", label: "View" },
      ],
      onMenuOpen,
    });
    const bar = barOf(view);
    const disabled = byValue(bar, "edit") as HTMLElement;
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    expect(disabled.hasAttribute("disabled")).toBe(true);
    expect(disabled.getAttribute("tabindex")).toBe("-1");

    byValue(bar, "file")?.focus();
    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(byValue(bar, "view"));

    disabled.click();
    flushSync();
    expect(onMenuOpen).not.toHaveBeenCalled();
  });

  it("puts host attributes on the bar", () => {
    const view = mountMenubar({ items, class: "host-bar", "data-testid": "bar", "aria-label": "Main" });
    const bar = barOf(view);
    expect(bar.className).toBe("host-bar");
    expect(bar.getAttribute("data-testid")).toBe("bar");
    expect(bar.getAttribute("aria-label")).toBe("Main");
  });
});
