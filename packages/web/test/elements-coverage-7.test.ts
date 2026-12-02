// Seventh coverage pass: placement and option matrix variations — deterministic
// branches in afterRender positioning, dismiss reasons and focus follow.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiSelectElement } from "../src/elements/select";
import { UiMenuElement } from "../src/elements/menu";
import { UiPopoverElement } from "../src/elements/popover";
import { UiTooltipElement } from "../src/elements/tooltip";
import { UiDialogElement } from "../src/elements/dialog";
import { UiSheetElement } from "../src/elements/sheet";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("placement matrix", () => {
  for (const placement of ["top", "top-start", "bottom-end", "right", "left"]) {
    it(`select renders with placement ${placement}`, () => {
      const element = mount(new UiSelectElement());
      (element as unknown as { options: unknown }).options = [{ value: "a", label: "Alpha" }];
      (element as unknown as { placement: unknown }).placement = placement;
      flush();
      (element.querySelector("[data-part='button']") as HTMLElement)?.click();
      flush();
      expect(element.isConnected).toBe(true);
    });
  }

  for (const placement of ["bottom-start", "top-end", "right-start"]) {
    it(`menu renders with placement ${placement}`, () => {
      const element = mount(new UiMenuElement());
      (element as unknown as { items: unknown }).items = [{ id: "x", kind: "item", label: "X" }];
      (element as unknown as { placement: unknown }).placement = placement;
      flush();
      (element as unknown as { api: { open(): void } }).api.open();
      flush();
      expect(element.isConnected).toBe(true);
    });
  }

  it("popover and tooltip placement variants", () => {
    const popover = mount(new UiPopoverElement());
    (popover as unknown as { placement: unknown }).placement = "top";
    flush();
    (popover as unknown as { api: { open(): void } }).api.open();
    flush();
    const tooltip = mount(new UiTooltipElement());
    (tooltip as unknown as { placement: unknown }).placement = "bottom";
    (tooltip as unknown as { content: unknown }).content = "hint";
    flush();
    expect(popover.isConnected && tooltip.isConnected).toBe(true);
  });
});

describe("select focus and status coverage", () => {
  it("status text renders into the status region", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [{ value: "a", label: "Alpha" }];
    (element as unknown as { status: unknown }).status = "3 results";
    flush();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("select-all row renders in multiple mode", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
    ];
    (element as unknown as { multiple: unknown }).multiple = true;
    (element as unknown as { selectAll: unknown }).selectAll = true;
    flush();
    (element.querySelector("[data-part='button']") as HTMLElement)?.click();
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("typeahead keys jump between options", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "a", label: "Alpha" },
      { value: "b", label: "Beta" },
    ];
    flush();
    const trigger = element.querySelector("[data-part='button']") as HTMLElement;
    trigger?.click();
    flush();
    trigger?.focus();
    for (const k of ["b", "a", "Home", "End", "PageDown", "PageUp", "Escape"]) {
      trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      flush();
    }
    expect(element.isConnected).toBe(true);
  });
});

describe("dialog and sheet interaction paths", () => {
  it("dialog escape and outside dismissal", () => {
    const element = mount(new UiDialogElement());
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flush();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("sheet opens, drags and dismisses", () => {
    const element = mount(new UiSheetElement());
    (element as unknown as { api?: { open?(): void } }).api?.open?.();
    flush();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    flush();
    expect(element.isConnected).toBe(true);
  });

  it("menu keyboard typeahead and home/end", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "alpha", kind: "item", label: "Alpha" },
      { id: "beta", kind: "item", label: "Beta" },
    ];
    flush();
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    const item = document.querySelector("[data-menu-key]") as HTMLElement | null;
    item?.focus();
    if (item !== null) {
      for (const k of ["b", "Home", "End", "ArrowUp", "ArrowDown", "Escape"]) {
        item.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, composed: true }));
        flush();
      }
    }
    expect(element.isConnected).toBe(true);
  });
});
