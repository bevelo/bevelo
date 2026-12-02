// The sidebar on Solid's headless path: the primitive owns the state and the
// landmark's attributes; Solid owns every element. These tests pin the markup,
// the children channels and the controlled contract.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { Sidebar, SidebarNavPart, SidebarRootPart } from "../src/sidebar";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const navOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[data-slot="sidebar-nav"]');
  if (found === null) {
    throw new Error("no nav");
  }
  return found;
};

describe("Solid Sidebar", () => {
  it("renders a labelled nav landmark that is open by default", () => {
    const view = renderView(() => (
      <Sidebar label="Workspace">
        <ul data-slot="links">
          <li>Home</li>
        </ul>
      </Sidebar>
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("ASIDE");
    expect(root.getAttribute("data-slot")).toBe("sidebar");
    expect(root.getAttribute("data-part")).toBe("sidebar");
    expect(root.getAttribute("data-state")).toBe("expanded");
    const nav = navOf(view);
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Workspace");
    expect(nav.hasAttribute("hidden")).toBe(false);
    expect(nav.querySelector('[data-slot="content"] ul[data-slot=links]')).not.toBeNull();
  });

  it("renders a description list after the content slot", () => {
    const links: readonly Child[] = [{ tag: "a", attrs: { href: "/docs" }, children: ["Docs"] }];
    const view = renderView(() => <Sidebar children={links} />);
    const nav = navOf(view);
    expect(nav.querySelector('[data-slot="content"]')?.childElementCount).toBe(0);
    expect(nav.querySelector("a")?.textContent).toBe("Docs");
  });

  it("hides and inerts an offcanvas nav when collapsed", () => {
    const view = renderView(() => <Sidebar defaultOpen={false} />);
    const nav = navOf(view);
    expect(nav.hasAttribute("hidden")).toBe(true);
    // Solid writes a boolean prop as the DOM property; jsdom has no `inert`
    // reflector, so the property is the fact to read here (a browser reflects it
    // onto the attribute).
    expect((nav as HTMLElement & { inert?: boolean }).inert).toBe(true);
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-state")).toBe("collapsed");
  });

  it("keeps an icon-collapsed sidebar on screen and reachable", () => {
    const view = renderView(() => <Sidebar collapsible="icon" defaultOpen={false} />);
    expect(navOf(view).hasAttribute("hidden")).toBe(false);
    expect(navOf(view).hasAttribute("inert")).toBe(false);
    expect((view.firstElementChild as HTMLElement).getAttribute("data-collapsible")).toBe("icon");
  });

  it("follows a controlled value reactively and reports a request", () => {
    const onOpenChange = vi.fn();
    const [open, setOpen] = createSignal(false);
    const view = renderView(() => (
      <Sidebar open={open()} onOpenChange={onOpenChange} />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-state")).toBe("collapsed");
    expect(navOf(view).hasAttribute("hidden")).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();

    setOpen(true);
    expect(root.getAttribute("data-state")).toBe("expanded");
    expect(navOf(view).hasAttribute("hidden")).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("writes the host's channels onto the surface", () => {
    const view = renderView(() => (
      <Sidebar class="rail" style={{ width: "240px" }} data-testid="side" />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("rail");
    expect(root.style.width).toBe("240px");
    expect(root.getAttribute("data-testid")).toBe("side");
  });

  it("renders the composition parts with the instance's attributes", () => {
    const view = renderView(() => (
      <SidebarRootPart label="Parts">
        <SidebarNavPart />
      </SidebarRootPart>
    ));
    expect(view.querySelector("aside[data-part=sidebar]")).not.toBeNull();
    expect(view.querySelector("nav[data-part=nav]")?.getAttribute("aria-label")).toBe("Parts");
  });
});
