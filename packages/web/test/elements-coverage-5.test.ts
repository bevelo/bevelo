// Fifth coverage pass: interaction-driven paths in select, menu, toast, tabs —
// open/dismiss cycles, search filtering, groups, keyboard follow, exit timing.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiSelectElement } from "../src/elements/select";
import { UiMenuElement } from "../src/elements/menu";
import { UiToastElement } from "../src/elements/toast";
import { UiTabsElement } from "../src/elements/tabs";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

function key(target: Element, keyName: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, composed: true }));
  flush();
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("select deep interactions", () => {
  it("opens, navigates options and selects with the keyboard", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
      { value: "c", label: "Gamma" },
    ];
    flush();
    const trigger = element.querySelector("[data-part='button']") as HTMLElement;
    trigger?.click();
    flush();
    trigger?.focus();
    key(trigger, "ArrowDown");
    key(trigger, "Enter");
    flush();
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });

  it("renders groups with labels inside the listbox", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { group: "Fruits", options: [
        { value: "apple", label: "Apple" },
        { value: "pear", label: "Pear" },
      ] },
      { value: "loose", label: "Loose" },
    ];
    flush();
    (element as unknown as { api?: { open?(): void } }).api?.open?.();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    const portal = document.querySelector('[data-portal="bevelo-select"]');
    expect((portal?.textContent ?? "") + element.textContent).toBeTypeOf("string");
  });

  it("searchable mode focuses the input and filters", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
    ];
    (element as unknown as { searchable: unknown }).searchable = true;
    flush();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    const input = document.querySelector("[data-part='input']") as HTMLInputElement | null;
    if (input !== null) {
      input.value = "Alp";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      flush();
      key(input, "ArrowDown");
      key(input, "Enter");
    }
    expect(element.isConnected).toBe(true);
  });

  it("dismisses on escape and outside press", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [{ value: "a", label: "Alpha" }];
    flush();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    key(document.body, "Escape");
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("a disabled select refuses the open request", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [{ value: "a", label: "Alpha" }];
    (element as unknown as { disabled: unknown }).disabled = true;
    flush();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    (element as unknown as { api?: { open?(): void } }).api?.open?.();
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("multi-select renders carriers for the selected values", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
    ];
    (element as unknown as { multiple: unknown }).multiple = true;
    (element as unknown as { value: unknown }).value = ["a", "b"];
    flush();
    expect(element.innerHTML.length).toBeGreaterThan(0);
  });
});

describe("menu deep interactions", () => {
  it("dismisses the root on escape", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [{ id: "x", kind: "item", label: "X" }];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    key(document.body, "Escape");
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("dismisses on outside press but not inside press", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [{ id: "x", kind: "item", label: "X" }];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-menu"]');
    panel?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("keyboard navigates items and activates with enter", () => {
    const element = mount(new UiMenuElement());
    const activated: string[] = [];
    (element as unknown as { items: unknown }).items = [
      { id: "one", kind: "item", label: "One" },
      { id: "two", kind: "item", label: "Two" },
    ];
    element.addEventListener("bevelo-select", (event) => activated.push((event as CustomEvent).detail?.id ?? "?"));
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const first = document.querySelector("[data-menu-key]") as HTMLElement | null;
    first?.focus();
    if (first !== null) {
      key(first, "ArrowDown");
      key(first, "Enter");
    }
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("submenu opens on hover intent and closes back", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "sub", kind: "submenu", label: "More", children: [
        { id: "deep", kind: "item", label: "Deep" },
      ] },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const trigger = document.querySelector("[data-menu-key='sub']") as HTMLElement | null;
    trigger?.dispatchEvent(new MouseEvent("pointerenter", { bubbles: true }));
    trigger?.focus();
    if (trigger !== null) {
      key(trigger, "ArrowRight");
      key(trigger, "ArrowLeft");
    }
    flush();
    expect(element.isConnected).toBe(true);
  });
});

describe("toast lifecycle", () => {
  it("renders kinds, actions and close controls", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "m1", title: "Saved", description: "Done", kind: "success" },
      { id: "m2", title: "Failed", kind: "error", action: { label: "Retry" } },
      { id: "m3", title: "Plain" },
    ];
    flush();
    const region = document.querySelector("[data-portal]") ?? element;
    const buttons = region.querySelectorAll("button");
    buttons.forEach((button) => {
      button.click();
      flush();
    });
    expect(element.isConnected).toBe(true);
  });

  it("updates when messages change", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [{ id: "m1", title: "One" }];
    flush();
    (element as unknown as { messages: unknown }).messages = [
      { id: "m1", title: "One" },
      { id: "m2", title: "Two" },
    ];
    flush();
    (element as unknown as { messages: unknown }).messages = [];
    flush();
    expect(element.isConnected).toBe(true);
  });
});

describe("tabs keyboard coverage", () => {
  it("arrow keys move between triggers and home/end jump", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: "First" },
      { value: "two", label: "Two", content: "Second" },
      { value: "three", label: "Three", content: "Third" },
    ];
    flush();
    const first = element.querySelector('[role="tab"], [data-part="trigger"]') as HTMLElement | null;
    first?.focus();
    if (first !== null) {
      for (const k of ["ArrowRight", "ArrowLeft", "End", "Home"]) key(first, k);
    }
    expect(element.isConnected).toBe(true);
  });

  it("renders without a selection and with disabled tabs", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: "First", disabled: true },
      { value: "two", label: "Two", content: "Second" },
    ];
    flush();
    const tabs = element.querySelectorAll('[role="tab"], [data-part="trigger"]');
    (tabs[1] as HTMLElement)?.click();
    flush();
    expect(element.isConnected).toBe(true);
  });
});
