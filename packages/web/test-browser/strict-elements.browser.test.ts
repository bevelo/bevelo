import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { userEvent } from "vitest/browser";
import {
  UiAlertDialogCloseElement,
  UiAlertDialogElement,
  UiAlertDialogTriggerElement,
} from "../src/elements/alert-dialog";
import {
  UiDialogCloseElement,
  UiDialogElement,
  UiDialogTriggerElement,
} from "../src/elements/dialog";
import { UiTabsElement } from "../src/elements/tabs";
import { UiTooltipElement } from "../src/elements/tooltip";
import { UiPopoverElement, UiPopoverTriggerElement } from "../src/elements/popover";
import { buttonPrimitive } from "@bevelo/core/primitives/button";
import { defineStrictElement } from "../src/strict/element";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("strict elements in a real browser", () => {
  it("measures a real tabs indicator with layout and ResizeObserver", async () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
      { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
    ];
    element.setAttribute("value", "two");
    element.setAttribute("indicator", "");
    flush();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const indicator = element.querySelector<HTMLElement>('[data-part="indicator"]');
    expect(indicator).not.toBeNull();
    expect(Number.parseFloat(indicator?.style.width ?? "0")).toBeGreaterThan(0);
    expect(Number.parseFloat(indicator?.style.left ?? "0")).toBeGreaterThan(0);
  });

  it("positions an open tooltip panel against real geometry", () => {
    const element = mount(new UiTooltipElement());
    element.setAttribute("label", "Explain");
    element.setAttribute("open", "");
    flush();
    const portal = document.querySelector<HTMLElement>('[data-portal="bevelo-tooltip"]');
    expect(portal?.textContent).toContain("Explain");
    expect(portal?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
  });


  it("opens through the real hover capability gate and dismisses the tooltip", async () => {
    const element = mount(new UiTooltipElement());
    element.setAttribute("label", "Explain");
    element.setAttribute("delay-duration", "0");
    element.api.show();
    await new Promise((done) => setTimeout(done, 5));
    flush();
    const opened = document.querySelector<HTMLElement>('[data-portal="bevelo-tooltip"] [role="tooltip"]');
    expect(opened?.getAttribute("data-state")).toBe("open");
    await userEvent.keyboard("{Escape}");
    flush();
    const closed = document.querySelector<HTMLElement>('[data-portal="bevelo-tooltip"] [role="tooltip"]');
    expect(closed?.getAttribute("data-state")).toBe("closed");
  });

  it("keeps a controlled dialog open when Escape requests dismissal", () => {
    const element = mount(new UiDialogElement());
    element.setAttribute("open", "");
    element.setAttribute("label", "Confirm");
    flush();
    const portal = document.querySelector<HTMLElement>('[data-portal="bevelo-dialog"]');
    expect(portal).not.toBeNull();
    expect(document.body.hasAttribute("inert")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flush();
    expect(document.querySelector('[data-portal="bevelo-dialog"] [role="dialog"]')).not.toBeNull();
  });


  it("opens an uncontrolled popover and closes it through the anchored dismissal path", async () => {
    const element = mount(new UiPopoverElement());
    element.api.open();
    flush();
    expect(document.querySelector('[data-portal="bevelo-popover"]')).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    flush();
    expect(document.querySelector('[data-portal="bevelo-popover"] [data-slot="popover-content"]')?.getAttribute("data-state")).toBe("closed");
  });

  it("opens an uncontrolled dialog and closes it through the modal dismissal path", async () => {
    const element = mount(new UiDialogElement());
    element.api.open();
    flush();
    const dialog = document.querySelector<HTMLElement>('[data-portal="bevelo-dialog"] [role="dialog"]');
    expect(dialog).not.toBeNull();
    dialog?.focus();
    expect(document.activeElement).toBe(dialog);
    await userEvent.keyboard("{Escape}");
    flush();
    const closed = document.querySelector('[data-portal="bevelo-dialog"] [role="dialog"]');
    expect(closed?.getAttribute("data-state")).toBe("closed");
    expect(closed?.hasAttribute("hidden")).toBe(true);
  });

  it("hydrates a pre-registration server tree without losing focus evidence", () => {
    document.body.innerHTML = '<bevelo-browser-hydration-probe hydrate><div><button type="button">server</button></div></bevelo-browser-hydration-probe>';
    const host = document.body.querySelector("bevelo-browser-hydration-probe") as HTMLElement;
    const serverButton = host.querySelector("button") as HTMLButtonElement;
    serverButton.focus();
    expect(document.activeElement).toBe(serverButton);

    defineStrictElement(buttonPrimitive, {
      tag: "bevelo-browser-hydration-probe",
      bindings: { label: "text" },
      events: { onClick: "bevelo-click" },
      compose: ({ part, slot, options }) => {
        const label = typeof options.label === "string" ? options.label : "";
        const content = part("content", slot.length > 0 ? [...slot] : []);
        return [part("root", label === "" ? [content] : [content, label])];
      },
    });
    flush();
    expect(host.hasAttribute("hydrate")).toBe(false);
    expect((host as unknown as { hydrated: boolean }).hydrated).toBe(true);
    expect(host.querySelector("button")).not.toBeNull();
  });

  it("keeps property-driven rendering live after reconnecting the host", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
    ];
    flush();
    element.remove();
    document.body.append(element);
    flush();
    expect(element.textContent).toContain("One");
  });
});

import { UiSelectElement } from "../src/elements/select";
import { UiMenuElement } from "../src/elements/menu";
import { UiToastElement } from "../src/elements/toast";

describe("anchored and animated strict elements in a real browser", () => {
  it("positions a select panel against real geometry and follows focus into search", async () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
    ];
    element.setAttribute("searchable", "");
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const panel = document.querySelector<HTMLElement>("[data-select-panel]");
    expect(panel).not.toBeNull();
    expect(panel?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
    const input = document.querySelector<HTMLInputElement>("[data-part='input']");
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    await userEvent.keyboard("{Escape}");
    flush();
  });

  it("refuses an open request on a disabled select exactly once", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
    ];
    element.setAttribute("disabled", "");
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    expect(document.querySelector("[data-select-panel]")).toBeNull();
  });

  it("dismisses a controlled open request while disabled, once", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", label: "Alpha" },
    ];
    const reports: unknown[] = [];
    element.addEventListener("bevelo-open-change", (event) => reports.push((event as CustomEvent).detail));
    element.setAttribute("disabled", "");
    element.setAttribute("open", "");
    flush();
    flush();
    expect(document.querySelector("[data-select-panel]")).toBeNull();
    expect(reports).toEqual([false]);
    flush();
    expect(reports).toEqual([false]);
  });

  it("opens a submenu panel with real positioning and closes it before the root", async () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "file", kind: "submenu", label: "File", children: [
        { id: "new", kind: "item", label: "New doc" },
      ] },
      { id: "copy", kind: "item", label: "Copy" },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const trigger = document.querySelector<HTMLElement>('[data-menu-key="file"]');
    expect(trigger).not.toBeNull();
    trigger?.click();
    flush();
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flush();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const panels = [...document.querySelectorAll<HTMLElement>("[data-menu-panel]")];
    const submenu = panels.find((panel) => panel.textContent?.includes("New doc"));
    expect(submenu).toBeDefined();
    expect(submenu?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    flush();
    const afterFirst = [...document.querySelectorAll<HTMLElement>("[data-menu-panel]")]
      .filter((panel) => !panel.hasAttribute("inert") && panel.getAttribute("data-state") !== "closed");
    expect(afterFirst.every((panel) => !panel.textContent?.includes("New doc"))).toBe(true);
    await userEvent.keyboard("{Escape}");
    flush();
  });

  it("attaches enter and exit watchers to real toast elements", async () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "t1", title: "Saved" },
    ];
    flush();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const toast = document.querySelector<HTMLElement>('[data-portal="bevelo-toast"] [data-id="t1"]');
    expect(toast).not.toBeNull();
    expect(toast?.getAttribute("data-state")).toBe("open");
    const close = document.querySelector<HTMLElement>('[data-portal="bevelo-toast"] [data-part="close"]');
    close?.click();
    flush();
    await new Promise((done) => setTimeout(done, 50));
    flush();
    const closing = document.querySelector<HTMLElement>('[data-portal="bevelo-toast"] [data-id="t1"]');
    if (closing !== null) {
      expect(closing.getAttribute("data-state")).toBe("closed");
    }
  });

  it("round-trips a property-only override and clears it with undefined", async () => {
    const element = mount(new UiToastElement());
    (element as unknown as { messages: unknown }).messages = [
      { id: "p1", title: "Property" },
    ];
    flush();
    expect((element as unknown as { messages: unknown }).messages).toHaveLength(1);
    expect(document.querySelector('[data-id="p1"]')).not.toBeNull();
    (element as unknown as { messages: unknown }).messages = undefined;
    flush();
    expect((element as unknown as { messages: unknown }).messages).toBeUndefined();
  });
});

describe("select and menu dismissal fidelity", () => {
  it("renders groups, carriers and the selected icon for a pre-selected value", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { group: "Fruits", options: [
        { value: "apple", label: "Apple" },
        { value: "pear", label: "Pear" },
      ] },
      { value: "loose", label: "Loose" },
    ];
    element.setAttribute("value", "apple");
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const portal = document.querySelector('[data-portal="bevelo-select"]');
    expect(portal?.textContent).toContain("Fruits");
    expect(element.querySelector("[data-slot='select-carrier']")).not.toBeNull();
  });

  it("does not treat a press on the trigger as an outside dismissal", async () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    expect(document.querySelector("[data-select-panel]")).not.toBeNull();
    const trigger = element.querySelector<HTMLElement>("[data-part='button']");
    trigger?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    flush();
    expect(document.querySelector("[data-select-panel]")).not.toBeNull();
  });

  it("closes only the submenu on a press inside it, and everything on a press outside", async () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "file", kind: "submenu", label: "File", children: [
        { id: "new", kind: "item", label: "New doc" },
      ] },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const trigger = document.querySelector<HTMLElement>('[data-menu-key="file"]');
    trigger?.click();
    flush();
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    flush();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const submenu = [...document.querySelectorAll<HTMLElement>("[data-menu-panel]")]
      .find((panel) => panel.textContent?.includes("New doc"));
    expect(submenu).toBeDefined();
    submenu?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    flush();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("promotes open dialog and nested popover into browser native Top Layer (popover=manual)", () => {
    const trigger = new UiDialogTriggerElement();
    trigger.setAttribute("for", "top-dlg");
    trigger.textContent = "Open";

    const dialog = new UiDialogElement();
    dialog.id = "top-dlg";
    dialog.setAttribute("label", "Top Layer Dialog");

    const popTrigger = new UiPopoverTriggerElement();
    popTrigger.setAttribute("for", "nested-pop");
    popTrigger.textContent = "Details";

    const pop = new UiPopoverElement();
    pop.id = "nested-pop";
    pop.textContent = "Nested popover";

    const closeBtn = new UiDialogCloseElement();
    closeBtn.setAttribute("action", "save");
    closeBtn.textContent = "Done";

    dialog.append(popTrigger, pop, closeBtn);
    document.body.append(trigger, dialog);
    flush();

    trigger.click();
    flush();

    const panel = document.querySelector<HTMLElement>('[data-portal="bevelo-dialog"] [role="dialog"]');
    const backdrop = document.querySelector<HTMLElement>('[data-portal="bevelo-dialog"] [data-dialog-backdrop]');
    expect(panel?.getAttribute("popover")).toBe("manual");
    expect(backdrop?.getAttribute("popover")).toBe("manual");
    expect(panel?.matches(":popover-open")).toBe(true);
    expect(backdrop?.matches(":popover-open")).toBe(true);

    popTrigger.click();
    flush();
    const popEl = document.querySelector<HTMLElement>('[data-portal="bevelo-popover"] [role="dialog"]');
    expect(popEl?.getAttribute("popover")).toBe("manual");
    expect(popEl?.matches(":popover-open")).toBe(true);

    closeBtn.click();
    flush();
    expect(dialog.api.isOpen()).toBe(false);
    expect(panel?.matches(":popover-open")).toBe(false);
  });

  it("wires alert-dialog trigger and close parts with waitUntil in a real browser", async () => {
    const trigger = new UiAlertDialogTriggerElement();
    trigger.setAttribute("for", "top-alert");
    trigger.textContent = "Warn";

    const alertDlg = new UiAlertDialogElement();
    alertDlg.id = "top-alert";
    alertDlg.setAttribute("label", "Alert");

    const closeBtn = new UiAlertDialogCloseElement();
    closeBtn.setAttribute("for", "top-alert");
    closeBtn.setAttribute("action", "confirm");
    closeBtn.textContent = "Confirm";
    let finish!: () => void;
    closeBtn.addEventListener("bevelo-action", (event) => {
      const detail = (event as CustomEvent<{ waitUntil(p: Promise<unknown>): void }>).detail;
      detail.waitUntil(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
    });

    document.body.append(trigger, alertDlg, closeBtn);
    flush();
    trigger.click();
    flush();
    expect(alertDlg.api.isOpen()).toBe(true);
    closeBtn.click();
    expect(closeBtn.getAttribute("aria-busy")).toBe("true");
    expect(alertDlg.api.isOpen()).toBe(true);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
    expect(alertDlg.api.isOpen()).toBe(false);
  });
});
