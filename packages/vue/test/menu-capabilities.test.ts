// What a React `Menu` host can do, a Vue host can do too: place the panel,
// drive it imperatively, hear selections and checked changes, open it from a
// trigger button or a context area, and render groups, separators, icons and
// submenus.
import { describe, expect, it, vi } from "vite-plus/test";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import type { PrimitiveMenuApi, PrimitiveMenuItem } from "@bevelo/core";
import { Menu } from "../src/menu";
import { TriggerMenu } from "../src/trigger-menu";

const ITEMS: PrimitiveMenuItem[] = [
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

async function settle(): Promise<void> {
  await nextTick();
  await nextTick();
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
  it("capability(menu.positioning) places the panel from side, align and offset", async () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const wrapper = mount(Menu, {
      props: { items: ITEMS, defaultOpen: true, anchor: () => anchor, side: "right", align: "end", offset: 13 },
      attachTo: document.body,
    });
    await settle();
    expect(rootPanel().getAttribute("data-side")).toBe("right");
    expect(rootPanel().getAttribute("data-align")).toBe("end");
    wrapper.unmount();
    anchor.remove();
  });

  it("capability(menu.controller) exposes the primitive api and fills a controller", async () => {
    const controller: { api?: PrimitiveMenuApi } = {};
    const wrapper = mount(Menu, { props: { items: ITEMS, controller }, attachTo: document.body });
    await settle();
    const exposed = (wrapper.vm as unknown as { api: PrimitiveMenuApi }).api;
    expect(exposed).toBe(controller.api);
    expect(exposed.isOpen()).toBe(false);
    exposed.open();
    await settle();
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    exposed.close();
    await settle();
    expect(exposed.isOpen()).toBe(false);
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
  });

  it("capability(menu.action) reports an activated command's id through select", async () => {
    const onSelect = vi.fn();
    const wrapper = mount(Menu, {
      props: { items: ITEMS, defaultOpen: true, onSelect },
      attachTo: document.body,
    });
    await settle();
    row("Cut").click();
    await settle();
    expect(onSelect).toHaveBeenCalledWith("cut");
    wrapper.unmount();
  });

  it("capability(menu.checked-change) reports checkbox and radio changes with their ids", async () => {
    const onCheckedChange = vi.fn();
    const onChange = vi.fn();
    const wrapper = mount(Menu, {
      props: { items: ITEMS, defaultOpen: true, closeOnSelect: false, onCheckedChange, onChange },
      attachTo: document.body,
    });
    await settle();
    row("Grid").click();
    await settle();
    expect(onCheckedChange).toHaveBeenLastCalledWith(true, { value: "grid" });
    expect(row("Grid").getAttribute("aria-checked")).toBe("true");
    row("Grid").click();
    await settle();
    expect(onCheckedChange).toHaveBeenLastCalledWith(false, { value: "grid" });
    row("Ruler").click();
    await settle();
    expect(onCheckedChange).toHaveBeenLastCalledWith(false, { value: "ruler" });
    row("Large").click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith("large");
    expect(row("Large").getAttribute("aria-checked")).toBe("true");
    expect(row("Small").getAttribute("aria-checked")).toBe("false");
    row("Cut").click();
    await settle();
    expect(onCheckedChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("capability(menu.items) renders groups, separators, icons and submenus", async () => {
    const wrapper = mount(Menu, { props: { items: ITEMS, defaultOpen: true }, attachTo: document.body });
    await settle();
    const panel = rootPanel();
    expect(panel.querySelectorAll("[role='group']")).toHaveLength(2);
    expect(panel.querySelector("[role='separator']")).not.toBeNull();
    expect(panel.querySelector("[data-testid='cut-icon']")).not.toBeNull();
    const share = row("Share");
    expect(share.getAttribute("aria-haspopup")).toBe("menu");
    share.click();
    await settle();
    expect(share.getAttribute("aria-expanded")).toBe("true");
    expect(row("Mail")).toBeTruthy();
    wrapper.unmount();
  });

  it("capability(menu.inline) renders in place, keeps close lifecycle with the host, and portals submenus", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const onOpenChange = vi.fn();
    const wrapper = mount(Menu, {
      props: { items: ITEMS, defaultOpen: true, inline: true, onOpenChange },
      attachTo: host,
    });
    await settle();
    const panel = host.querySelector("[role='menu']");
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("style") ?? "").not.toContain("position: fixed");
    row("Cut").click();
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "select" }));
    expect(panel?.getAttribute("data-state")).toBe("open");
    row("Share").click();
    await settle();
    expect(host.querySelectorAll("[role='menu']")).toHaveLength(1);
    expect(document.body.querySelectorAll("[role='menu']").length).toBeGreaterThan(1);
    wrapper.unmount();
    host.remove();
  });

  it("capability(menu.trigger) opens from a trigger button that announces the menu", async () => {
    const wrapper = mount(TriggerMenu, {
      props: { items: ITEMS, triggerLabel: "Edit" },
      attachTo: document.body,
    });
    await settle();
    const button = document.body.querySelector("button[aria-haspopup='menu']") as HTMLButtonElement;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    await settle();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    wrapper.unmount();
  });

  it("capability(menu.context-trigger) opens at the pointer from a context area", async () => {
    const area = document.createElement("div");
    document.body.append(area);
    const open = ref(false);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Menu, {
            items: ITEMS,
            contextTrigger: () => area,
            open: open.value,
            "onUpdate:open": (next: boolean) => {
              open.value = next;
            },
          }),
      }),
      { attachTo: document.body },
    );
    await settle();
    area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 50 }));
    await settle();
    expect(open.value).toBe(true);
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    wrapper.unmount();
    area.remove();
  });
});
