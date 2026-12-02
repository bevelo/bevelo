// The imperative handles a React host reaches through `controller` on the
// menu family, reached the same way on Solid, plus the navigation menu's
// placement and custom content.

import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { ContextMenu, createContextMenuController } from "../src/context-menu";
import { Menubar, createMenubarController } from "../src/menubar";
import { NavigationMenu, createNavigationMenuController } from "../src/navigation-menu";
import { Toolbar, createToolbarController } from "../src/toolbar";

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

const NAV_ITEMS = [
  { id: "products", label: "Products", content: ["Every product"] },
  { id: "docs", label: "Docs", content: ["Every guide"] },
];

describe("menu family controllers", () => {
  it("capability(menubar.controller) moves focus and the tab stop through the controller", () => {
    const controller = createMenubarController();
    renderView(() => (
      <Menubar
        items={[{ value: "file", label: "File" }, { value: "view", label: "View" }]}
        controller={controller}
      />
    ));
    expect(controller.activeValue).toBe("file");
    controller.focusItem("view");
    expect(controller.activeValue).toBe("view");
    expect(document.activeElement?.textContent).toBe("View");
  });

  it("capability(context-menu.controller) opens at a point through the controller", () => {
    const controller = createContextMenuController();
    renderView(() => <ContextMenu items={[{ id: "rename", label: "Rename" }]} controller={controller} />);
    controller.openAt(40, 60);
    expect(controller.isOpen()).toBe(true);
    expect(controller.point()).toEqual({ x: 40, y: 60 });
    expect(document.body.querySelector("[role='menu']")).not.toBeNull();
    controller.close();
    expect(controller.isOpen()).toBe(false);
  });

  it("capability(toolbar.controller) focuses the tab stop and moves it through the controller", () => {
    const controller = createToolbarController();
    renderView(() => (
      <Toolbar
        label="Format"
        controller={controller}
        items={[
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ]}
      />
    ));
    controller.focus();
    expect(document.activeElement?.textContent).toBe("Bold");
    controller.focusItem("italic");
    expect(controller.activeValue).toBe("italic");
    (document.activeElement as HTMLElement).blur();
    controller.focus();
    expect(document.activeElement?.textContent).toBe("Italic");
  });

  it("capability(navigation-menu.controller) opens and closes a section through the controller", () => {
    const controller = createNavigationMenuController();
    renderView(() => <NavigationMenu items={NAV_ITEMS} controller={controller} />);
    controller.open("docs");
    expect(controller.visibleOpenId()).toBe("docs");
    expect(document.body.textContent).toContain("Every guide");
    controller.close();
    expect(controller.isOpen()).toBe(false);
  });

  it("capability(navigation-menu.positioning) places the open panel from side and align", () => {
    renderView(() => (
      <NavigationMenu items={NAV_ITEMS} side="right" align="end" offset={4} openId="products" />
    ));
    const viewport = document.body.querySelector("[data-part='viewport']") as HTMLElement;
    expect(viewport.getAttribute("data-side")).toBe("right");
    expect(viewport.getAttribute("data-align")).toBe("end");
  });

  it("capability(navigation-menu.custom-content) renders triggers and the open panel from render functions", () => {
    renderView(() => (
      <NavigationMenu
        items={NAV_ITEMS}
        openId="docs"
        item={({ item, open }) => <strong data-open={String(open)}>{item.label}</strong>}
        panel={({ item }) => (
          <a href={"/" + item.id} aria-current="page">
            Go to {item.id}
          </a>
        )}
      />
    ));
    const triggers = [...document.body.querySelectorAll("button strong[data-open]")];
    expect(triggers.map((node) => node.getAttribute("data-open"))).toEqual(["false", "true"]);
    expect(document.body.querySelector("a[aria-current='page']")?.getAttribute("href")).toBe("/docs");
  });
});
