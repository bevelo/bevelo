// The tabs' behavioral contract in svelte: selection can render from part
// props, but DOM focus movement, manual activation, and indicator measurement
// live in the list/indicator bindings.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Tabs from "../src/tabs.svelte";
import type { PrimitiveTabsItem } from "@bevelo/core/primitives/tabs";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountTabs(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Tabs, { target, props }) as never);
  flushSync();
  return target;
}

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One", content: ["First"] },
  { value: "two", label: "Two", content: ["Second"] },
  { value: "three", label: "Three" },
];

const tabs = (host: ParentNode): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-part="tab"]'),
];
const tab = (host: ParentNode, value: string): HTMLButtonElement | undefined =>
  tabs(host).find((element) => element.id.endsWith("-tab-" + value));
const panels = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[data-part="panel"]'),
];
const panel = (host: ParentNode, value: string): HTMLElement | undefined =>
  panels(host).find((element) => element.id.endsWith("-panel-" + value));
const tabStops = (host: ParentNode): HTMLElement[] =>
  tabs(host).filter((element) => element.getAttribute("tabindex") === "0");
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event.defaultPrevented;
};

describe("svelte tabs", () => {
  it("renders the tablist, one tab per item, and every panel", () => {
    const host = mountTabs({ id: "t", label: "Sections", items });
    const tablist = host.querySelector<HTMLElement>("[role=tablist]");
    expect(tablist?.getAttribute("data-part")).toBe("list");
    expect(tablist?.getAttribute("aria-label")).toBe("Sections");
    expect(tabs(host)).toHaveLength(3);
    expect(panels(host)).toHaveLength(3);
    expect(tab(host, "one")?.id).toBe("t-tab-one");
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("false");
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
    expect(panel(host, "one")?.getAttribute("role")).toBe("tabpanel");
    expect(panel(host, "one")?.getAttribute("aria-labelledby")).toBe("t-tab-one");
    expect(panel(host, "one")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(true);
    expect(panel(host, "one")?.textContent).toBe("First");
  });

  it("selects on click and reports the value once", () => {
    const seen: string[] = [];
    const host = mountTabs({ items, onValueChange: (value: string) => seen.push(value) });
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "one")?.hasAttribute("hidden")).toBe(true);
    expect(tabStops(host)).toEqual([tab(host, "two")]);
  });

  it("refuses a disabled tab's press", () => {
    const seen: string[] = [];
    const host = mountTabs({
      items: [
        { value: "one", label: "One" },
        { value: "two", label: "Two", disabled: true },
      ],
      onValueChange: (value: string) => seen.push(value),
    });
    expect(tab(host, "two")?.getAttribute("aria-disabled")).toBe("true");
    click(tab(host, "two") as Element);
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves focus and selection with the arrow keys", () => {
    const seen: string[] = [];
    const host = mountTabs({ items, onValueChange: (value: string) => seen.push(value) });
    expect(press(tab(host, "one") as Element, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("follows the live reading direction for horizontal arrows", () => {
    const host = mountTabs({ items });
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    if (root === null) throw new Error("no tabs root");
    root.style.direction = "rtl";

    expect(press(tab(host, "one") as Element, "ArrowLeft")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");

    press(tab(host, "two") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "one"));
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves only focus in manual mode and selects on Enter", () => {
    const seen: string[] = [];
    const host = mountTabs({
      items,
      activationMode: "manual",
      onValueChange: (value: string) => seen.push(value),
    });
    press(tab(host, "one") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    press(tab(host, "two") as Element, "Enter");
    expect(seen).toEqual(["two"]);
  });

  it("omits inactive panels and their references when mountAllPanels is off", () => {
    const host = mountTabs({ items, mountAllPanels: false, id: "t" });
    expect(panels(host)).toHaveLength(1);
    expect(panel(host, "one")).toBeDefined();
    expect(tab(host, "two")?.hasAttribute("aria-controls")).toBe(false);
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
  });

  it("measures and positions the opted-in indicator", () => {
    const host = mountTabs({ items, indicator: true });
    const indicator = host.querySelector<HTMLElement>('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("tabs-indicator");
    expect(indicator?.getAttribute("role")).toBe("presentation");
    expect(indicator?.parentElement?.getAttribute("role")).toBe("tablist");
    expect(indicator?.parentElement?.style.position).toBe("relative");
    expect(indicator?.style.width).toBe("0px");
  });

  it("puts host attributes on the root and keeps id as a prefix", () => {
    const host = mountTabs({ items, id: "t", class: "host", "data-testid": "tabs" });
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    expect(root?.className).toBe("host");
    expect(root?.getAttribute("data-testid")).toBe("tabs");
    expect(root?.hasAttribute("id")).toBe(false);
  });
});
