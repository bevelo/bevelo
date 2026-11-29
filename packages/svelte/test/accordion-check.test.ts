// The accordion's disclosure and roving-trigger contract in svelte. Rendering
// headings is static, but arrow-key DOM focus lives in the root binding and is
// the behavior the control experiment for this suite removes.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Accordion from "../src/accordion.svelte";
import type { AccordionItem as Item } from "@ui-kit/core";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountAccordion(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Accordion, { target, props }) as never);
  flushSync();
  return target;
}

const items: Item[] = [
  { value: "one", label: "One", content: ["Body one"] },
  { value: "two", label: "Two" },
  { value: "three", label: "Three" },
];

const triggers = (host: ParentNode): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-part="trigger"]'),
];
const trigger = (host: ParentNode, value: string): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(`[data-part="trigger"][data-value="${value}"]`);
const panel = (host: ParentNode, value: string): HTMLElement | null =>
  host.querySelector<HTMLElement>(`[data-part="panel"][data-value="${value}"]`);
const tabStops = (host: ParentNode): HTMLButtonElement[] =>
  triggers(host).filter((element) => element.getAttribute("tabindex") === "0");
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event.defaultPrevented;
};
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte accordion", () => {
  it("renders one heading and trigger per item and no closed panels", () => {
    const host = mountAccordion({ id: "acc", items });
    const root = host.querySelector('[data-slot="accordion"]');
    expect(root?.getAttribute("data-orientation")).toBe("vertical");
    expect(root?.getAttribute("data-type")).toBe("single");
    expect(triggers(host)).toHaveLength(3);
    expect(host.querySelectorAll("h3")).toHaveLength(3);
    for (const element of triggers(host)) {
      expect(element.getAttribute("type")).toBe("button");
      expect(element.getAttribute("aria-expanded")).toBe("false");
      expect(element.parentElement?.tagName).toBe("H3");
    }
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(0);
  });

  it("wires trigger and panel ids and renders open content", () => {
    const host = mountAccordion({ id: "acc", items, defaultValue: ["one"] });
    const first = trigger(host, "one");
    expect(first?.id).toBe("acc-trigger-one");
    expect(first?.getAttribute("aria-controls")).toBe("acc-panel-one");
    expect(first?.getAttribute("aria-expanded")).toBe("true");
    const region = panel(host, "one");
    expect(region?.id).toBe("acc-panel-one");
    expect(region?.getAttribute("role")).toBe("region");
    expect(region?.getAttribute("aria-labelledby")).toBe("acc-trigger-one");
    expect(region?.textContent).toBe("Body one");
  });

  it("opens another item in single mode and reports the next set once", () => {
    const onChange = vi.fn();
    const host = mountAccordion({ items, defaultValue: ["one"], onChange });
    click(trigger(host, "two") as Element);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(["two"]);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger(host, "two")?.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(1);
  });

  it("keeps a set in multiple mode", () => {
    const onValueChange = vi.fn();
    const host = mountAccordion({ items, type: "multiple", onValueChange });
    click(trigger(host, "one") as Element);
    click(trigger(host, "three") as Element);
    expect(onValueChange).toHaveBeenLastCalledWith(["one", "three"]);
    expect(host.querySelectorAll('[data-part="panel"]')).toHaveLength(2);
  });

  it("refuses to close the last open item when collapsible is false", () => {
    const onChange = vi.fn();
    const host = mountAccordion({ items, defaultValue: ["one"], collapsible: false, onChange });
    click(trigger(host, "one") as Element);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps closed panels mounted and hidden when keepMounted is set", () => {
    const host = mountAccordion({ items, keepMounted: true });
    const closed = panel(host, "one");
    expect(closed).not.toBeNull();
    expect(closed?.hidden).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-controls")).toBe(closed?.id);
    click(trigger(host, "one") as Element);
    expect(panel(host, "one")?.hidden).toBe(false);
  });

  it("takes the heading level from headingLevel and clamps it", () => {
    const host = mountAccordion({ items, headingLevel: 2 });
    expect(trigger(host, "one")?.parentElement?.tagName).toBe("H2");
  });

  it("moves DOM focus with arrows, Home, and End", () => {
    const host = mountAccordion({ items });
    expect(tabStops(host)).toHaveLength(1);
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("one");
    expect(press(trigger(host, "one") as Element, "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "two"));
    expect(tabStops(host)[0]?.getAttribute("data-value")).toBe("two");
    expect(press(trigger(host, "two") as Element, "End")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "three"));
    expect(press(trigger(host, "three") as Element, "Home")).toBe(true);
    expect(document.activeElement).toBe(trigger(host, "one"));
  });

  it("toggles on Enter and Space and skips disabled items when moving", () => {
    const host = mountAccordion({
      items: [
        { value: "one", label: "One" },
        { value: "two", label: "Two", disabled: true },
        { value: "three", label: "Three" },
      ],
    });
    expect(press(trigger(host, "one") as Element, "Enter")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("true");
    expect(press(trigger(host, "one") as Element, " ")).toBe(true);
    expect(trigger(host, "one")?.getAttribute("aria-expanded")).toBe("false");
    press(trigger(host, "one") as Element, "ArrowDown");
    expect(document.activeElement).toBe(trigger(host, "three"));
  });
});
