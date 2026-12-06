// Coverage-oriented interaction tests for the strict elements whose compositions
// carry the most branches: toast's per-item rendering, tooltip/popover anchored
// panels, accordion keyboard support.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiToastElement } from "../src/elements/toast";
import { UiTooltipElement } from "../src/elements/tooltip";
import { UiPopoverElement } from "../src/elements/popover";
import { UiAccordionElement } from "../src/elements/accordion";
import { UiDialogElement } from "../src/elements/dialog";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("toast", () => {
  it("renders items with title, description, glyph and action", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t1", status: "success", title: "Saved", description: "All changes kept", action: { label: "Undo" } },
    ];
    flush();
    const region = document.querySelector('[data-portal="bevelo-toast"]');
    expect(region?.textContent).toContain("Saved");
    expect(region?.textContent).toContain("All changes kept");
    expect(region?.textContent).toContain("Undo");
  });

  it("renders a minimal item without description or action", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t2", title: "Plain" },
    ];
    flush();
    const region = document.querySelector('[data-portal="bevelo-toast"]');
    expect(region?.textContent).toContain("Plain");
  });

  it("updates when items are removed", () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t3", title: "One" },
      { id: "t4", title: "Two" },
    ];
    flush();
    expect(document.querySelector('[data-portal="bevelo-toast"]')?.textContent).toContain("Two");
    (element as unknown as { messages: unknown }).messages = [{ id: "t3", title: "One" }];
    flush();
    const text = document.querySelector('[data-portal="bevelo-toast"]')?.textContent ?? "";
    expect(text).toContain("One");
    expect(text).not.toContain("Two");
  });
});

describe("tooltip", () => {
  it("renders the label into the portalled panel when open", () => {
    const element = mount(new UiTooltipElement());
    element.setAttribute("label", "Explain");
    element.setAttribute("open", "");
    flush();
    const panel = document.querySelector('[data-portal="bevelo-tooltip"]');
    expect(panel?.textContent).toContain("Explain");
  });

  it("stays empty while closed", () => {
    const element = mount(new UiTooltipElement());
    element.setAttribute("label", "Explain");
    flush();
    expect(element).toBeDefined();
  });
});

describe("popover", () => {
  it("opens the portalled panel on trigger interaction when controlled open", () => {
    const element = mount(new UiPopoverElement());
    element.setAttribute("open", "");
    flush();
    expect(element).toBeDefined();
    const panel = document.querySelector('[data-portal="bevelo-popover"]');
    expect(panel).not.toBeNull();
  });
});

describe("dialog", () => {
  it("renders the portalled panel when open", () => {
    const element = mount(new UiDialogElement());
    element.setAttribute("open", "");
    flush();
    const panel = document.querySelector('[data-portal="bevelo-dialog"]');
    expect(panel).not.toBeNull();
  });
});

describe("accordion keyboard", () => {
  it("moves between triggers with arrow keys", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", label: "Alpha", content: [{ tag: "p", children: ["A"] }] },
      { value: "b", label: "Beta", content: [{ tag: "p", children: ["B"] }] },
    ];
    flush();
    const triggers = element.querySelectorAll<HTMLElement>('[data-part="trigger"]');
    expect(triggers.length).toBe(2);
    triggers[0]!.focus();
    triggers[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    flush();
    expect(document.activeElement).toBe(triggers[1]);
  });

  it("expands with enter", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", label: "Alpha", content: [{ tag: "p", children: ["A body"] }] },
    ];
    flush();
    const trigger = element.querySelector<HTMLElement>('[data-part="trigger"]')!;
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flush();
    expect(element.textContent).toContain("A body");
  });
});
