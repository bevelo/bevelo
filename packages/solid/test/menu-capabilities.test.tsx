// What a React `Menu` host can do, a Solid host can do too: place the panel,
// drive it imperatively, hear selections and checked changes, open it from a
// trigger button or a context area, and render groups, separators, icons and
// submenus.

import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { PrimitiveMenuItem } from "@bevelo/core";
import { Menu, createMenuController } from "../src/menu";
import { TriggerMenu } from "../src/trigger-menu";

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

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): void {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function row(label: string): HTMLElement {
  const node = [...document.body.querySelectorAll("[data-menu-label]")].find(
    (n) => n.textContent === label,
  );
  const item = node?.closest("[role^='menuitem']");
  if (!(item instanceof HTMLElement)) throw new Error("no row " + label);
  return item;
}

function rootPanel(): HTMLElement {
  const panel = document.body.querySelector("[role='menu']");
  if (!(panel instanceof HTMLElement)) throw new Error("no panel");
  return panel;
}

describe("Menu capabilities", () => {
  it("capability(menu.positioning) places the panel from side, align and offset", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    renderView(() => (
      <Menu items={ITEMS} defaultOpen anchor={() => anchor} side="right" align="end" offset={13} />
    ));
    expect(rootPanel().getAttribute("data-side")).toBe("right");
    expect(rootPanel().getAttribute("data-align")).toBe("end");
  });

  it("capability(menu.controller) drives the menu through a controller", () => {
    const controller = createMenuController();
    renderView(() => <Menu items={ITEMS} controller={controller} />);
    expect(controller.isOpen()).toBe(false);
    controller.open();
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    expect(controller.isOpen()).toBe(true);
    controller.close();
    expect(controller.isOpen()).toBe(false);
    dispose?.();
    dispose = undefined;
    expect(() => controller.isOpen()).toThrow(/not mounted/u);
  });

  it("capability(menu.action) reports an activated command's id through onSelect", () => {
    const onSelect = vi.fn();
    renderView(() => <Menu items={ITEMS} defaultOpen onSelect={onSelect} />);
    click(row("Cut"));
    expect(onSelect).toHaveBeenCalledWith("cut");
  });

  it("capability(menu.checked-change) reports checkbox and radio changes with their ids", () => {
    const onCheckedChange = vi.fn();
    const onChange = vi.fn();
    renderView(() => (
      <Menu
        items={ITEMS}
        defaultOpen
        closeOnSelect={false}
        onCheckedChange={onCheckedChange}
        onChange={onChange}
      />
    ));
    click(row("Grid"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(true, { value: "grid" });
    expect(row("Grid").getAttribute("aria-checked")).toBe("true");
    click(row("Grid"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false, { value: "grid" });
    click(row("Ruler"));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false, { value: "ruler" });
    click(row("Large"));
    expect(onChange).toHaveBeenLastCalledWith("large");
    expect(row("Large").getAttribute("aria-checked")).toBe("true");
    expect(row("Small").getAttribute("aria-checked")).toBe("false");
    click(row("Cut"));
    expect(onCheckedChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("capability(menu.items) renders groups, separators, icons and submenus", () => {
    renderView(() => <Menu items={ITEMS} defaultOpen />);
    const panel = rootPanel();
    expect(panel.querySelectorAll("[role='group']")).toHaveLength(2);
    expect(panel.querySelector("[role='separator']")).not.toBeNull();
    expect(panel.querySelector("[data-testid='cut-icon']")).not.toBeNull();
    const share = row("Share");
    expect(share.getAttribute("aria-haspopup")).toBe("menu");
    click(share);
    // The tree is rebuilt when the open chain changes, so the row is read again.
    expect(row("Share").getAttribute("aria-expanded")).toBe("true");
    expect(row("Mail")).toBeTruthy();
  });

  it("capability(menu.inline) renders in place, keeps close lifecycle with the host, and portals submenus", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const onOpenChange = vi.fn();
    const disposeInline = render(() => (
      <Menu items={ITEMS} defaultOpen inline onOpenChange={onOpenChange} />
    ), host);
    const panel = host.querySelector("[role='menu']");
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("style") ?? "").not.toContain("position: fixed");
    click(row("Cut"));
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "select" }));
    expect(panel?.getAttribute("data-state")).toBe("open");
    click(row("Share"));
    expect(host.querySelectorAll("[role='menu']")).toHaveLength(1);
    expect(document.body.querySelectorAll("[role='menu']").length).toBeGreaterThan(1);
    disposeInline();
  });

  it("capability(menu.trigger) opens from a trigger button that announces the menu", () => {
    renderView(() => <TriggerMenu triggerLabel="Edit" items={ITEMS} />);
    const button = document.body.querySelector("button[aria-haspopup='menu']") as HTMLButtonElement;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
  });

  it("capability(menu.context-trigger) opens at the pointer from a context area", () => {
    const area = document.createElement("div");
    document.body.append(area);
    const onOpenChange = vi.fn();
    renderView(() => <Menu items={ITEMS} contextTrigger={() => area} onOpenChange={onOpenChange} />);
    area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 50 }));
    expect(onOpenChange.mock.calls[0]?.[0]).toBe(true);
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
  });
});
