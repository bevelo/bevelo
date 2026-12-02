// Behaviour of the composed picker and menu elements: the parts a user acts on
// open the panel, the nested elements receive their wiring, and reports reach
// the host.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";
import { portalContainerOf } from "../src/strict/element";

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelectorAll("[data-portal]").forEach((node) => node.remove());
});

describe("picker and menu elements", () => {
  it("combobox filters its options as the user types and reports the commit", () => {
    const combobox = document.createElement("bevelo-combobox");
    combobox.label = "Fruit";
    combobox.options = [
      { value: "apple", label: "Apple" },
      { value: "banana", label: "Banana" },
    ];
    const changes: unknown[] = [];
    combobox.addEventListener("bevelo-change", (event) => changes.push(event.detail));
    document.body.append(combobox);
    flush();
    const input = combobox.querySelector("input") as HTMLInputElement;
    input.focus();
    input.value = "ban";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    const panel = portalContainerOf(combobox);
    const options = [...(panel?.querySelectorAll("[role='option']") ?? [])].map((node) => node.textContent);
    expect(options.some((text) => text?.includes("Banana"))).toBe(true);
    expect(options.some((text) => text?.includes("Apple"))).toBe(false);
    (panel?.querySelector("[role='option']") as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    flush();
    expect(changes.map((detail) => (Array.isArray(detail) ? detail[0] : detail))).toContain("banana");
  });

  it("date picker opens a calendar for the visible month", () => {
    const picker = document.createElement("bevelo-date-picker");
    picker.label = "Due";
    picker.defaultValue = { year: 2026, month: 3, day: 4 };
    document.body.append(picker);
    flush();
    picker.api.open?.();
    flush();
    const calendar = portalContainerOf(picker)?.querySelector("bevelo-calendar") as HTMLElementTagNameMap["bevelo-calendar"] | null;
    expect(calendar).not.toBeNull();
    expect(calendar?.month).toEqual({ year: 2026, month: 3, day: 1 });
    expect(calendar?.querySelectorAll("[role='gridcell'], td, button").length).toBeGreaterThan(27);
  });

  it("trigger menu opens its nested menu from the trigger and reports the selection", () => {
    const menu = document.createElement("bevelo-trigger-menu");
    menu.triggerLabel = "Actions";
    menu.items = [
      { id: "copy", label: "Copy" },
      { id: "paste", label: "Paste" },
    ];
    const selected: unknown[] = [];
    menu.addEventListener("bevelo-select", (event) => selected.push(event.detail));
    document.body.append(menu);
    flush();
    const trigger = menu.querySelector("button") as HTMLButtonElement;
    expect(trigger.textContent).toBe("Actions");
    trigger.click();
    flush();
    const inner = menu.querySelector("bevelo-menu") as HTMLElement;
    const items = portalContainerOf(inner)?.querySelectorAll("[role='menuitem']") ?? [];
    expect(items.length).toBe(2);
    (items[1] as HTMLElement).click();
    flush();
    expect(selected).toEqual(["paste"]);
  });

  it("context menu opens its nested menu on a context-menu gesture", () => {
    const context = document.createElement("bevelo-context-menu");
    context.items = [{ id: "rename", label: "Rename" }];
    const region = document.createElement("div");
    region.textContent = "Right click here";
    context.append(region);
    const opened: unknown[] = [];
    context.addEventListener("bevelo-open-change", (event) => opened.push(event.detail));
    document.body.append(context);
    flush();
    region.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
    flush();
    const inner = context.querySelector("bevelo-menu") as HTMLElement;
    expect(portalContainerOf(inner)?.querySelectorAll("[role='menuitem']").length).toBe(1);
    expect(opened).toContain(true);
  });

  it("collapsible toggles its panel from the trigger", () => {
    const collapsible = document.createElement("bevelo-collapsible");
    collapsible.label = "Details";
    collapsible.append(document.createTextNode("Hidden text"));
    document.body.append(collapsible);
    flush();
    const trigger = collapsible.querySelector("button") as HTMLButtonElement;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    flush();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });
});
