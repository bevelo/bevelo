// The sidebar on the headless path: the primitive owns the state and the
// landmark's attributes; React owns every element. These tests pin the markup
// the view-based component produced, the controlled contract and the host
// channels it accepted.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import { Sidebar, createSidebarController } from "../src/sidebar";
import { SidebarNavPart, SidebarRootPart } from "../src/sidebar-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const navOf = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[data-slot="sidebar-nav"]');
  if (found === null) {
    throw new Error("no nav");
  }
  return found;
};

describe("Sidebar", () => {
  it("renders a labelled nav landmark that is open by default", () => {
    const view = render(
      <Sidebar label="Workspace">
        <ul data-slot="links">
          <li>Home</li>
        </ul>
      </Sidebar>,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("ASIDE");
    expect(root.getAttribute("data-slot")).toBe("sidebar");
    expect(root.getAttribute("data-part")).toBe("sidebar");
    expect(root.getAttribute("data-state")).toBe("expanded");
    expect(root.getAttribute("data-side")).toBe("left");
    expect(root.getAttribute("data-collapsible")).toBe("offcanvas");
    const nav = navOf(view.container);
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Workspace");
    expect(nav.hasAttribute("hidden")).toBe(false);
    // The host's nodes are in the content slot, inside the landmark.
    const slot = nav.querySelector('[data-slot="content"]');
    expect(slot?.querySelector("ul[data-slot=links]")).not.toBeNull();
    view.unmount();
  });

  it("drops an empty landmark name rather than announcing blank", () => {
    const view = render(<Sidebar label="" />);
    expect(navOf(view.container).hasAttribute("aria-label")).toBe(false);
    view.unmount();
  });

  it("renders a description list after the content slot", () => {
    const links: readonly Child[] = [{ tag: "a", attrs: { href: "/docs" }, children: ["Docs"] }];
    const view = render(<Sidebar children={links} />);
    const nav = navOf(view.container);
    expect(nav.querySelector('[data-slot="content"]')?.childElementCount).toBe(0);
    expect(nav.querySelector("a")?.textContent).toBe("Docs");
    view.unmount();
  });

  it("hides and inerts an offcanvas nav when collapsed, and keeps an icon rail on screen", () => {
    const view = render(<Sidebar defaultOpen={false} />);
    expect(navOf(view.container).hasAttribute("hidden")).toBe(true);
    expect(navOf(view.container).hasAttribute("inert")).toBe(true);
    view.unmount();

    const icon = render(<Sidebar collapsible="icon" defaultOpen={false} />);
    expect(navOf(icon.container).hasAttribute("hidden")).toBe(false);
    expect(navOf(icon.container).hasAttribute("inert")).toBe(false);
    icon.unmount();
  });

  it("reports a toggle through the controller and follows it", () => {
    const onOpenChange = vi.fn();
    const shell = createSidebarController();
    const ref = createRef<HTMLElement>();
    const view = render(<Sidebar ref={ref} controller={shell} onOpenChange={onOpenChange} />);
    expect(shell.isOpen()).toBe(true);
    act(() => {
      shell.toggle();
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(shell.isOpen()).toBe(false);
    expect((view.container.firstElementChild as HTMLElement).getAttribute("data-state")).toBe(
      "collapsed",
    );
    // `ref` receives the element; the api lives on the controller.
    expect(ref.current).toBe(view.container.firstElementChild);
    view.unmount();
  });

  it("follows a controlled value without reporting it, and still reports a gesture", () => {
    const onOpenChange = vi.fn();
    const shell = createSidebarController();
    const view = render(<Sidebar controller={shell} open={false} onOpenChange={onOpenChange} />);
    expect((view.container.firstElementChild as HTMLElement).getAttribute("data-state")).toBe(
      "collapsed",
    );
    expect(onOpenChange).not.toHaveBeenCalled();

    act(() => {
      shell.toggle();
    });
    expect(onOpenChange).toHaveBeenCalledWith(true);
    // The kernel refuses the write: the host still owns the value.
    expect((view.container.firstElementChild as HTMLElement).getAttribute("data-state")).toBe(
      "collapsed",
    );

    view.rerender(<Sidebar controller={shell} open onOpenChange={onOpenChange} />);
    expect((view.container.firstElementChild as HTMLElement).getAttribute("data-state")).toBe(
      "expanded",
    );
    view.unmount();
  });

  it("writes the host's channels onto the surface", () => {
    const view = render(<Sidebar className="rail" style={{ width: 240 }} data-testid="side" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toBe("rail");
    expect(root.style.width).toBe("240px");
    expect(root.getAttribute("data-testid")).toBe("side");
    view.unmount();
  });

  it("renders the composition parts with the instance's attributes", () => {
    const view = render(
      <SidebarRootPart label="Parts">
        <SidebarNavPart />
      </SidebarRootPart>,
    );
    expect(view.container.querySelector("aside[data-part=sidebar]")).not.toBeNull();
    expect(view.container.querySelector("nav[data-part=nav]")?.getAttribute("aria-label")).toBe(
      "Parts",
    );
    view.unmount();
  });
});

describe("Sidebar server render", () => {
  it("renders the aside and the open nav", () => {
    const html = renderToStaticMarkup(
      <Sidebar label="Workspace">
        <ul>
          <li>Home</li>
        </ul>
      </Sidebar>,
    );
    expect(html).toContain("<aside");
    expect(html).toContain('data-state="expanded"');
    expect(html).toContain('aria-label="Workspace"');
    expect(html).toContain("<nav");
    expect(html).toContain("Home");
  });

  it("renders a collapsed offcanvas nav hidden and inert", () => {
    const html = renderToStaticMarkup(<Sidebar defaultOpen={false} />);
    expect(html).toContain('data-state="collapsed"');
    expect(html).toContain("hidden");
    expect(html).toContain("inert");
  });
});
