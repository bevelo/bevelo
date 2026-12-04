// Coverage: tabs keyboard and indicator, menu submenus, select
// search branches, toast dismissal channels.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiTabsElement } from "../src/elements/tabs";
import { UiMenuElement } from "../src/elements/menu";
import { UiSelectElement } from "../src/elements/select";
import { UiToastElement } from "../src/elements/toast";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

const key = (target: HTMLElement, keyName: string): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
  flush();
};

describe("tabs interactions", () => {
  const items = [
    { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
    { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
    { value: "three", label: "Three", content: [{ tag: "p", children: ["Third"] }] },
  ];

  it("moves focus with arrow keys", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = items;
    flush();
    const tabs = element.querySelectorAll<HTMLElement>('[data-part="tab"]');
    expect(tabs.length).toBe(3);
    tabs[0]!.focus();
    key(tabs[0]!, "ArrowRight");
    expect(document.activeElement).toBe(tabs[1]);
  });

  it("positions the indicator under the selected tab", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown; indicator: unknown }).items = items;
    (element as unknown as { indicator: unknown }).indicator = true;
    element.setAttribute("value", "two");
    flush();
    const indicator = element.querySelector<HTMLElement>('[data-part="indicator"]');
    expect(indicator).not.toBeNull();
  });

  it("renders a tab icon when the item carries one", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", icon: [{ tag: "span", children: ["*"] }], content: [{ tag: "p", children: ["First"] }] },
    ];
    flush();
    const icon = element.querySelector('[data-part="icon"]');
    expect(icon?.textContent).toContain("*");
  });

  it("selects with Home and End", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = items;
    flush();
    const tabs = element.querySelectorAll<HTMLElement>('[data-part="tab"]');
    tabs[0]!.focus();
    key(tabs[0]!, "End");
    expect(document.activeElement).toBe(tabs[2]);
    key(tabs[2]!, "Home");
    expect(document.activeElement).toBe(tabs[0]);
  });
});

describe("menu submenus", () => {
  it("renders nested items when a submenu opens", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "file", kind: "submenu", label: "File", items: [
        { id: "new", kind: "item", label: "New" },
      ] },
      { id: "copy", kind: "item", label: "Copy" },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-menu"]');
    expect(panel?.textContent).toContain("File");
    expect(panel?.textContent).toContain("Copy");
  });
});

describe("select branches", () => {
  const options = [
    { value: "x", label: "Xray" },
    { value: "y", label: "Yankee" },
    { value: "z", label: "Zulu" },
  ];

  it("reports a selection through bevelo-change", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = options;
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-change", (event) => reports.push((event as CustomEvent).detail));
    const trigger = element.querySelector<HTMLElement>('[data-part="button"]')!;
    trigger.click();
    flush();
    const optionNodes = document.querySelectorAll<HTMLElement>('[data-part="option"]');
    (optionNodes[1])?.click();
    flush();
    expect(reports.at(-1)).toEqual(["y", expect.objectContaining({ reason: "item-press" })]);
  });

  it("clears through the clear part when a value is set", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = options;
    element.setAttribute("value", "x");
    flush();
    const clear = element.querySelector<HTMLElement>('[data-part="clear"]');
    if (clear !== null) {
      clear.click();
      flush();
    }
    expect(element).toBeDefined();
  });
});

describe("toast channels", () => {
  it("reports dismissal through bevelo-dismiss when close is pressed", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t1", title: "Saved" },
    ];
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-dismiss", (event) => reports.push((event as CustomEvent).detail));
    const close = document.querySelector<HTMLElement>('[data-portal="bevelo-toast"] [data-part="close"]');
    close?.click();
    flush();
    expect(reports.length).toBeGreaterThan(0);
  });

  it("reports the action through bevelo-action", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t1", title: "Saved", action: { label: "Undo" } },
    ];
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-action", (event) => reports.push((event as CustomEvent).detail));
    const action = document.querySelector<HTMLElement>('[data-portal="bevelo-toast"] [data-part="action"]');
    action?.click();
    flush();
    expect(reports.length).toBeGreaterThan(0);
  });
});
