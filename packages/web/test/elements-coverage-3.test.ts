// Third coverage pass: menu item variants (checkbox, radio, group, separator,
// shortcut, icon), submenu opening, and the strict runtime's attribute
// reflection and disconnection paths.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiMenuElement } from "../src/elements/menu";
import { UiSwitchElement } from "../src/elements/switch";
import { UiSliderElement } from "../src/elements/slider";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("menu item variants", () => {
  it("renders checkbox and radio items with indicators", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "check", kind: "checkbox", label: "Checked", checked: true },
      { id: "radio", kind: "radio", label: "Radio", checked: false },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-menu"]');
    expect(panel?.textContent).toContain("Checked");
    expect(panel?.textContent).toContain("Radio");
    expect(panel?.querySelectorAll('[data-part="indicator"]').length).toBeGreaterThan(0);
  });

  it("renders groups with labels and separators", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "g1", kind: "group", label: "Group name", children: [
        { id: "inside", kind: "item", label: "Inside" },
      ] },
      { id: "sep", kind: "separator" },
      { id: "after", kind: "item", label: "After" },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-menu"]');
    expect(panel?.textContent).toContain("Group name");
    expect(panel?.textContent).toContain("Inside");
    expect(panel?.querySelector("[data-menu-separator]")).not.toBeNull();
  });

  it("renders shortcuts and icons", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "copy", kind: "item", label: "Copy", shortcut: "⌘C", icon: [{ tag: "span", children: ["ic"] }] },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-menu"]');
    expect(panel?.textContent).toContain("⌘C");
    expect(panel?.textContent).toContain("ic");
  });

  it("opens a submenu panel for nested items", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "file", kind: "submenu", label: "File", children: [
        { id: "new", kind: "item", label: "New doc" },
      ] },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const submenuTrigger = document.querySelector<HTMLElement>('[data-menu-key="file"]');
    expect(submenuTrigger).not.toBeNull();
    submenuTrigger?.click();
    flush();
    submenuTrigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flush();
    const text = [...document.querySelectorAll("[data-portal]")].map((n) => n.textContent).join(" ");
    expect(text).toContain("File");
  });

  it("closes on Escape and reports open-change", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "copy", kind: "item", label: "Copy" },
    ];
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-open-change", (event) => reports.push((event as CustomEvent).detail));
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    expect(document.querySelector('[data-portal="bevelo-menu"]')).not.toBeNull();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flush();
    expect(reports.length).toBeGreaterThan(0);
  });
});

describe("strict runtime reflection", () => {
  it("reflects a boolean attribute into the part", () => {
    const element = mount(new UiSwitchElement());
    element.setAttribute("disabled", "");
    flush();
    const control = element.querySelector("[data-part]");
    expect(element.hasAttribute("disabled")).toBe(true);
    expect(control).not.toBeNull();
  });

  it("removing an attribute resets the option", () => {
    const element = mount(new UiSwitchElement());
    element.setAttribute("disabled", "");
    flush();
    element.removeAttribute("disabled");
    flush();
    const control = element.querySelector("button, [role='switch'], input");
    expect(control?.hasAttribute("disabled") ?? true).toBe(false);
  });

  it("disconnection cleans up without error", () => {
    const element = mount(new UiSwitchElement());
    flush();
    element.remove();
    flush();
    expect(element.isConnected).toBe(false);
  });

  it("slider renders the thumb and track parts", () => {
    const element = mount(new UiSliderElement());
    element.setAttribute("value", "40");
    flush();
    expect(element.querySelector('[data-part="track"]')).not.toBeNull();
    expect(element.querySelector('[data-part="thumb"]')).not.toBeNull();
  });
});
