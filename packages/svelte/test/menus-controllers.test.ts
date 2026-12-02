// The imperative handles a React host reaches through `controller` on the
// menu family: a Svelte host reaches them through each component's exported
// `api()`.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type {
  PrimitiveContextMenuApi,
  PrimitiveMenubarApi,
  PrimitiveNavigationMenuApi,
} from "@bevelo/core";
import { ContextMenu, Menubar, NavigationMenu, Toolbar } from "../src/index";
import type { ToolbarApi } from "../src/index";
import NavigationMenuHarness from "./navigation-menu-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function start(component: unknown, props: Record<string, unknown>): Record<string, unknown> {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as never, { target, props }) as Record<string, unknown>;
  apps.push(app);
  flushSync();
  return app;
}

function api<Api>(app: Record<string, unknown>): Api {
  return (app["api"] as () => Api)();
}

const NAV_ITEMS = [
  { id: "products", label: "Products", content: ["Every product"] },
  { id: "docs", label: "Docs", content: ["Every guide"] },
];

describe("menu family controllers", () => {
  it("capability(menubar.controller) moves focus and the tab stop through api()", () => {
    const app = start(Menubar, {
      items: [{ value: "file", label: "File" }, { value: "view", label: "View" }],
    });
    const bar = api<PrimitiveMenubarApi>(app);
    expect(bar.activeValue).toBe("file");
    bar.focusItem("view");
    flushSync();
    expect(bar.activeValue).toBe("view");
    expect(document.activeElement?.textContent).toBe("View");
  });

  it("capability(context-menu.controller) opens at a point through api()", () => {
    const app = start(ContextMenu, { items: [{ id: "rename", label: "Rename" }] });
    const menu = api<PrimitiveContextMenuApi>(app);
    menu.openAt(40, 60);
    flushSync();
    expect(menu.isOpen()).toBe(true);
    expect(menu.point()).toEqual({ x: 40, y: 60 });
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    menu.close();
    flushSync();
    expect(menu.isOpen()).toBe(false);
  });

  it("capability(toolbar.controller) focuses the tab stop and moves it through api()", () => {
    const app = start(Toolbar, {
      label: "Format",
      items: [
        { value: "bold", label: "Bold" },
        { value: "italic", label: "Italic" },
      ],
    });
    const toolbar = api<ToolbarApi>(app);
    toolbar.focus();
    flushSync();
    expect(document.activeElement?.textContent).toBe("Bold");
    toolbar.focusItem("italic");
    flushSync();
    expect(toolbar.activeValue).toBe("italic");
    (document.activeElement as HTMLElement).blur();
    toolbar.focus();
    flushSync();
    expect(document.activeElement?.textContent).toBe("Italic");
  });

  it("capability(navigation-menu.controller) opens and closes a section through api()", () => {
    const app = start(NavigationMenu, { items: NAV_ITEMS });
    const nav = api<PrimitiveNavigationMenuApi>(app);
    nav.open("docs");
    flushSync();
    expect(nav.visibleOpenId()).toBe("docs");
    expect(document.body.textContent).toContain("Every guide");
    nav.close();
    flushSync();
    expect(nav.isOpen()).toBe(false);
  });

  it("capability(navigation-menu.positioning) places the open panel from side and align", () => {
    start(NavigationMenu, { items: NAV_ITEMS, side: "right", align: "end", offset: 4, openId: "products" });
    const viewport = document.body.querySelector("[data-part='viewport']") as HTMLElement;
    expect(viewport.getAttribute("data-side")).toBe("right");
    expect(viewport.getAttribute("data-align")).toBe("end");
  });

  it("capability(navigation-menu.custom-content) renders triggers and the open panel from snippets", () => {
    start(NavigationMenuHarness, { items: NAV_ITEMS, openId: "docs" });
    const triggers = [...document.body.querySelectorAll("button strong[data-open]")];
    expect(triggers.map((node) => node.getAttribute("data-open"))).toEqual(["false", "true"]);
    expect(document.body.querySelector("a[aria-current='page']")?.getAttribute("href")).toBe("/docs");
  });

  it("capability(navigation-menu.container) portals overlays inside the panels into the given container", () => {
    const container = document.createElement("div");
    document.body.append(container);
    start(NavigationMenuHarness, { items: NAV_ITEMS, openId: "docs", container, overlay: true });
    expect(container.querySelector("[role='menu']")).not.toBeNull();
  });
});
