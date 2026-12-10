// What a React `Menu` host can do, a `<bevelo-menu>` host can do too: place the
// panel, drive it through `api`, hear selections and checked changes, open it
// from a trigger button or a context area, and render groups, separators,
// icons and submenus.

import { flush } from "@bevelo/core";
import type { PrimitiveMenuApi, PrimitiveMenuItem } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";
import { portalContainerOf } from "../src/strict/element";

const ITEMS: readonly PrimitiveMenuItem[] = [
  { id: "cut", label: "Cut", icon: [{ tag: "svg", attrs: { "data-testid": "cut-icon" }, children: [] }] },
  { id: "sep", label: "", kind: "separator" },
  {
    id: "view",
    label: "View",
    kind: "group",
    children: [
      { id: "grid", label: "Grid", kind: "checkbox" },
      { id: "ruler", label: "Ruler", kind: "checkbox", checked: true },
    ],
  },
  {
    id: "size",
    label: "Size",
    kind: "group",
    children: [
      { id: "small", label: "Small", kind: "radio" },
      { id: "large", label: "Large", kind: "radio" },
    ],
  },
  { id: "share", label: "Share", kind: "submenu", children: [{ id: "mail", label: "Mail" }] },
];

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelectorAll("[data-portal]").forEach((node) => node.remove());
});

function menu(attributes: Record<string, string> = {}): HTMLElement & { api: PrimitiveMenuApi } {
  const element = document.createElement("bevelo-menu");
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  (element as unknown as { items: unknown }).items = ITEMS;
  document.body.append(element);
  flush();
  return element as unknown as HTMLElement & { api: PrimitiveMenuApi };
}

function row(label: string): HTMLElement {
  const node = [...document.querySelectorAll("[data-menu-label]")].find((n) => n.textContent === label);
  const item = node?.closest("[role^='menuitem']");
  if (!(item instanceof HTMLElement)) throw new Error("no row " + label);
  return item;
}

function rootPanel(element: HTMLElement): HTMLElement {
  const panel = portalContainerOf(element)?.querySelector("[role='menu']");
  if (!(panel instanceof HTMLElement)) throw new Error("no panel");
  return panel;
}

function click(node: HTMLElement): void {
  node.click();
  flush();
}

describe("<bevelo-menu> capabilities", () => {
  it("capability(menu.positioning) places the panel from side, align and offset attributes", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const element = menu({ side: "right", align: "end", offset: "13", "default-open": "" });
    (element as unknown as { anchor: unknown }).anchor = () => anchor;
    flush();
    expect(rootPanel(element).getAttribute("data-side")).toBe("right");
    expect(rootPanel(element).getAttribute("data-align")).toBe("end");
  });

  it("capability(menu.controller) drives the menu through the element's api", () => {
    const element = menu();
    expect(element.api.isOpen()).toBe(false);
    element.api.open();
    flush();
    expect(rootPanel(element).getAttribute("data-state")).toBe("open");
    element.api.close();
    flush();
    expect(element.api.isOpen()).toBe(false);
  });

  it("capability(menu.action) reports an activated command's id through bevelo-select", () => {
    const element = menu({ "default-open": "" });
    const selected: unknown[] = [];
    element.addEventListener("bevelo-select", (event) => selected.push((event as CustomEvent).detail));
    click(row("Cut"));
    expect(selected).toEqual(["cut"]);
  });

  it("capability(menu.checked-change) reports checkbox and radio changes with their ids", () => {
    const element = menu({ "default-open": "" });
    const checks: unknown[] = [];
    const changes: unknown[] = [];
    element.addEventListener("bevelo-checked-change", (event) => checks.push((event as CustomEvent).detail));
    element.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent).detail));
    // A selection closes the panel, so each press opens it again first.
    const press = (label: string): void => {
      if (!element.api.isOpen()) {
        element.api.open();
        flush();
      }
      click(row(label));
    };
    press("Grid");
    expect(element.api.isChecked("view/grid")).toBe(true);
    press("Grid");
    press("Ruler");
    press("Large");
    expect(element.api.isChecked("size/large")).toBe(true);
    expect(element.api.isChecked("size/small")).toBe(false);
    press("Cut");
    expect(checks).toEqual([
      [true, { value: "grid" }],
      [false, { value: "grid" }],
      [false, { value: "ruler" }],
    ]);
    expect(changes).toEqual(["large"]);
  });

  it("capability(menu.items) renders groups, separators, icons and submenus", () => {
    const element = menu({ "default-open": "" });
    const panel = rootPanel(element);
    expect(panel.querySelectorAll("[role='group']")).toHaveLength(2);
    expect(panel.querySelector("[role='separator']")).not.toBeNull();
    expect(panel.querySelector("[data-testid='cut-icon']")).not.toBeNull();
    expect(row("Share").getAttribute("aria-haspopup")).toBe("menu");
    click(row("Share"));
    expect(row("Share").getAttribute("aria-expanded")).toBe("true");
    expect(row("Mail")).toBeTruthy();
  });

  it("capability(menu.inline) renders in place, keeps close lifecycle with the host, and portals submenus", () => {
    const element = menu({ "default-open": "", inline: "" });
    const panel = element.querySelector("[role='menu']");
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("style") ?? "").not.toContain("position: fixed");
    click(row("Cut"));
    expect(element.api.isOpen()).toBe(true);
    expect(panel?.getAttribute("data-state")).toBe("open");
    click(row("Share"));
    expect(element.querySelectorAll("[role='menu']")).toHaveLength(1);
    expect(document.querySelectorAll("[role='menu']").length).toBeGreaterThan(1);
  });

  it("capability(menu.trigger) opens from a trigger button that announces the menu", () => {
    const element = document.createElement("bevelo-trigger-menu");
    (element as unknown as { items: unknown }).items = ITEMS;
    document.body.append(element);
    flush();
    const button = element.querySelector("button[aria-haspopup='menu']") as HTMLButtonElement;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("capability(menu.context-trigger) opens at the pointer from a context area", () => {
    const area = document.createElement("div");
    document.body.append(area);
    const element = menu();
    (element as unknown as { contextTrigger: unknown }).contextTrigger = () => area;
    flush();
    const opened: unknown[] = [];
    element.addEventListener("bevelo-open-change", (event) => opened.push((event as CustomEvent).detail));
    area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 50 }));
    flush();
    expect(element.api.isOpen()).toBe(true);
    expect(opened.length).toBeGreaterThan(0);
  });
});
