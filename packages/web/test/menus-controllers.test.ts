// The imperative handles a React host reaches through `controller` on the
// menu family: on the elements they are the `api` property. Plus the
// navigation menu's placement attributes.

import { flush } from "@bevelo/core";
import type {
  PrimitiveContextMenuApi,
  PrimitiveMenubarApi,
  PrimitiveNavigationMenuApi,
} from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";
import type { UiToolbarApi } from "../src/elements/toolbar";

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelectorAll("[data-portal]").forEach((node) => node.remove());
});

function create<Api>(tag: string, props: Record<string, unknown>, attributes: Record<string, string> = {}): HTMLElement & { api: Api } {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  Object.assign(element, props);
  document.body.append(element);
  flush();
  return element as HTMLElement & { api: Api };
}

const NAV_ITEMS = [
  { id: "products", label: "Products", content: ["Every product"] },
  { id: "docs", label: "Docs", content: ["Every guide"] },
];

describe("menu family element apis", () => {
  it("capability(menubar.controller) moves focus and the tab stop through api", () => {
    const bar = create<PrimitiveMenubarApi>("bevelo-menubar", {
      items: [{ value: "file", label: "File" }, { value: "view", label: "View" }],
    });
    expect(bar.api.activeValue).toBe("file");
    bar.api.focusItem("view");
    flush();
    expect(bar.api.activeValue).toBe("view");
    expect(document.activeElement?.textContent).toBe("View");
  });

  it("capability(context-menu.controller) opens at a point through api", () => {
    const menu = create<PrimitiveContextMenuApi>("bevelo-context-menu", {
      items: [{ id: "rename", label: "Rename" }],
    });
    menu.api.openAt(40, 60);
    flush();
    expect(menu.api.isOpen()).toBe(true);
    expect(menu.api.point()).toEqual({ x: 40, y: 60 });
    menu.api.close();
    flush();
    expect(menu.api.isOpen()).toBe(false);
  });

  it("capability(toolbar.controller) focuses the tab stop and moves it through api", () => {
    const toolbar = create<UiToolbarApi>("bevelo-toolbar", {
      items: [
        { value: "bold", label: "Bold" },
        { value: "italic", label: "Italic" },
      ],
    }, { label: "Format" });
    expect(toolbar.api).toBe(toolbar.api);
    toolbar.api.focus();
    flush();
    expect(document.activeElement?.textContent).toBe("Bold");
    toolbar.api.focusItem("italic");
    flush();
    expect(toolbar.api.activeValue).toBe("italic");
    (document.activeElement as HTMLElement).blur();
    toolbar.api.focus();
    flush();
    expect(document.activeElement?.textContent).toBe("Italic");
  });

  it("capability(navigation-menu.controller) opens and closes a section through api", () => {
    const nav = create<PrimitiveNavigationMenuApi>("bevelo-navigation-menu", { items: NAV_ITEMS });
    nav.api.open("docs");
    flush();
    expect(nav.api.visibleOpenId()).toBe("docs");
    expect(nav.textContent).toContain("Every guide");
    nav.api.close();
    flush();
    expect(nav.api.isOpen()).toBe(false);
  });

  it("capability(navigation-menu.positioning) places the open panel from side and align attributes", () => {
    const nav = create<PrimitiveNavigationMenuApi>(
      "bevelo-navigation-menu",
      { items: NAV_ITEMS },
      { side: "right", align: "end", offset: "4" },
    );
    nav.api.open("products");
    flush();
    const viewport = nav.querySelector("[data-part='viewport']") as HTMLElement;
    expect(viewport.getAttribute("data-side")).toBe("right");
    expect(viewport.getAttribute("data-align")).toBe("end");
  });
});
