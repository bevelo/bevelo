// The imperative handles a React host reaches through `controller` on the
// menu family: a Vue host reaches them through the template ref's `api`.
import { describe, expect, it } from "vite-plus/test";
import { mount } from "@vue/test-utils";
import { h, nextTick } from "vue";
import type {
  PrimitiveContextMenuApi,
  PrimitiveMenubarApi,
  PrimitiveNavigationMenuApi,
} from "@bevelo/core";
import { ContextMenu } from "../src/context-menu";
import { Menubar } from "../src/menubar";
import { NavigationMenu } from "../src/navigation-menu";
import { Toolbar } from "../src/toolbar";
import type { ToolbarApi } from "../src/toolbar";

async function settle(): Promise<void> {
  await nextTick();
  await nextTick();
}

function exposed<Api>(wrapper: { vm: unknown }): Api {
  return (wrapper.vm as { api: Api }).api;
}

const NAV_ITEMS = [
  { id: "products", label: "Products", content: ["Every product"] },
  { id: "docs", label: "Docs", content: ["Every guide"] },
];

describe("menu family controllers", () => {
  it("capability(menubar.controller) moves focus and the tab stop through the exposed api", async () => {
    const wrapper = mount(Menubar, {
      props: { items: [{ value: "file", label: "File" }, { value: "view", label: "View" }] },
      attachTo: document.body,
    });
    await settle();
    const api = exposed<PrimitiveMenubarApi>(wrapper);
    expect(api.activeValue).toBe("file");
    api.focusItem("view");
    await settle();
    expect(api.activeValue).toBe("view");
    expect(document.activeElement?.textContent).toBe("View");
    wrapper.unmount();
  });

  it("capability(context-menu.controller) opens at a point through the exposed api", async () => {
    const wrapper = mount(ContextMenu, {
      props: { items: [{ id: "rename", label: "Rename" }] },
      attachTo: document.body,
    });
    await settle();
    const api = exposed<PrimitiveContextMenuApi>(wrapper);
    api.openAt(40, 60);
    await settle();
    expect(api.isOpen()).toBe(true);
    expect(api.point()).toEqual({ x: 40, y: 60 });
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    api.close();
    await settle();
    expect(api.isOpen()).toBe(false);
    wrapper.unmount();
  });

  it("capability(toolbar.controller) focuses the tab stop and moves it through the exposed api", async () => {
    const wrapper = mount(Toolbar, {
      props: {
        label: "Format",
        items: [
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ],
      },
      attachTo: document.body,
    });
    await settle();
    const api = exposed<ToolbarApi>(wrapper);
    api.focus();
    await settle();
    expect(document.activeElement?.textContent).toBe("Bold");
    api.focusItem("italic");
    await settle();
    expect(api.activeValue).toBe("italic");
    (document.activeElement as HTMLElement).blur();
    api.focus();
    await settle();
    expect(document.activeElement?.textContent).toBe("Italic");
    wrapper.unmount();
  });

  it("capability(navigation-menu.controller) opens and closes a section through the exposed api", async () => {
    const wrapper = mount(NavigationMenu, { props: { items: NAV_ITEMS }, attachTo: document.body });
    await settle();
    const api = exposed<PrimitiveNavigationMenuApi>(wrapper);
    api.open("docs");
    await settle();
    expect(api.visibleOpenId()).toBe("docs");
    expect(document.body.textContent).toContain("Every guide");
    api.close();
    await settle();
    expect(api.isOpen()).toBe(false);
    wrapper.unmount();
  });

  it("capability(navigation-menu.positioning) places the open panel from side and align", async () => {
    const wrapper = mount(NavigationMenu, {
      props: { items: NAV_ITEMS, side: "right", align: "end", offset: 4, openId: "products" },
      attachTo: document.body,
    });
    await settle();
    const viewport = document.body.querySelector("[data-part='viewport']") as HTMLElement;
    expect(viewport.getAttribute("data-side")).toBe("right");
    expect(viewport.getAttribute("data-align")).toBe("end");
    wrapper.unmount();
  });

  it("capability(navigation-menu.custom-content) renders triggers and the open panel from slots", async () => {
    const wrapper = mount(NavigationMenu, {
      props: { items: NAV_ITEMS, openId: "docs" },
      slots: {
        item: ({ item, open }: { item: { label: string }; open: boolean }) =>
          h("strong", { "data-open": String(open) }, item.label),
        panel: ({ item }: { item: { id: string } }) =>
          h("a", { href: "/" + item.id, "aria-current": "page" }, "Go to " + item.id),
      },
      attachTo: document.body,
    });
    await settle();
    const triggers = [...document.body.querySelectorAll("button strong[data-open]")];
    expect(triggers.map((node) => node.getAttribute("data-open"))).toEqual(["false", "true"]);
    const link = document.body.querySelector("a[aria-current='page']");
    expect(link?.getAttribute("href")).toBe("/docs");
    wrapper.unmount();
  });

  it("capability(navigation-menu.container) portals overlays inside the panels into the given container", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const wrapper = mount(NavigationMenu, {
      props: { items: NAV_ITEMS, openId: "docs", container },
      slots: {
        panel: () =>
          h(ContextMenu, { items: [{ id: "copy", label: "Copy" }], defaultOpen: true }),
      },
      attachTo: document.body,
    });
    await settle();
    expect(container.querySelector("[role='menu']")).not.toBeNull();
    wrapper.unmount();
    container.remove();
  });
});
