// The primitives whose behaviour a table test cannot see.
//
// Four of the twenty own something a mount-and-forward assertion would miss:
// the context menu opens at the point it was given, the loader arms a delay and
// cancels it, the sidebar makes a collapsed offcanvas nav inert, and the icon
// button hosts the real button and hands it the host's content.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Schedule } from "@ui-kit/core";
import { ContextMenu } from "../src/context-menu";
import { IconButton } from "../src/icon-button";
import { Loader } from "../src/loader";
import { Sidebar, createSidebarController } from "../src/sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;
let active: { unmount(): void } | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const view = {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
      if (active === view) {
        active = undefined;
      }
    },
  };
  active = view;
  return view;
}

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error('no element for ' + selector);
  }
  return found;
}

/** A click on a real DOM element, flushed through React. */
function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

afterEach(() => {
  active?.unmount();
  active = undefined;
  document.body.innerHTML = "";
});

describe("context menu", () => {
  it("opens at the point the host named", () => {
    const view = render(
      <ContextMenu
        x={40}
        y={60}
        defaultOpen
        items={[{ id: "copy", label: "Copy" }]}
      />,
    );
    const anchor = element('[data-slot="context-menu-anchor"]');
    expect(anchor.style.left).toBe("40px");
    expect(anchor.style.top).toBe("60px");
    const menu = element('[role="menu"]');
    expect(menu.getAttribute("data-state")).toBe("open");
    expect(menu.textContent).toContain("Copy");
    view.unmount();
  });

  it("reports the item that was chosen, then closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <ContextMenu
        defaultOpen
        onSelect={onSelect}
        onOpenChange={onOpenChange}
        items={[{ id: "copy", label: "Copy" }]}
      />,
    );
    click(element('[role="menuitem"]'));
    expect(onSelect).toHaveBeenCalledWith("copy");
    expect(onOpenChange).toHaveBeenCalledWith(
      false,
      expect.objectContaining({ reason: "select" }),
    );
    view.unmount();
  });
});

describe("loader", () => {
  it("waits out its delay before it paints, and reports when it does", () => {
    const jobs: { run: () => void; cancelled: boolean }[] = [];
    const schedule: Schedule = (run) => {
      const job = { run, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    };
    const onVisibleChange = vi.fn();
    const view = render(
      <Loader loading label="Saving" delay={300} schedule={schedule} onVisibleChange={onVisibleChange} />,
    );
    const root = element('[data-slot="loader"]');
    expect(root.getAttribute("data-state")).toBe("waiting");
    expect(root.hasAttribute("data-visible")).toBe(false);
    // A re-arm replaces the pending timer rather than stacking one, so the
    // test drives the job that is still live.
    const pending = jobs.filter((job) => !job.cancelled);
    expect(pending).toHaveLength(1);
    act(() => {
      pending[0]?.run();
    });
    expect(root.getAttribute("data-state")).toBe("shown");
    expect(root.hasAttribute("data-visible")).toBe(true);
    expect(onVisibleChange).toHaveBeenCalledWith(true);
    expect(root.textContent).toContain("Saving");
    view.unmount();
  });

  it("calls the delay off when the work finishes first", () => {
    const jobs: { run: () => void; cancelled: boolean }[] = [];
    const schedule: Schedule = (run) => {
      const job = { run, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    };
    const view = render(<Loader loading label="Saving" schedule={schedule} />);
    const root = element('[data-slot="loader"]');
    expect(jobs.filter((job) => !job.cancelled)).toHaveLength(1);
    view.rerender(<Loader loading={false} label="Saving" schedule={schedule} />);
    expect(jobs.every((job) => job.cancelled)).toBe(true);
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-visible")).toBe(false);
    view.unmount();
  });
});

describe("sidebar", () => {
  it("makes a collapsed offcanvas nav inert rather than moving it off screen", () => {
    const shell = createSidebarController();
    const view = render(
      <Sidebar controller={shell} defaultOpen={false}>
        <a href="#inbox">Inbox</a>
      </Sidebar>,
    );
    const root = element('[data-slot="sidebar"]');
    const nav = element('[data-slot="sidebar-nav"]');
    expect(root.getAttribute("data-state")).toBe("collapsed");
    expect(nav.hasAttribute("hidden")).toBe(true);
    expect(nav.hasAttribute("inert")).toBe(true);
    act(() => {
      shell.open();
    });
    expect(root.getAttribute("data-state")).toBe("expanded");
    expect(nav.hasAttribute("hidden")).toBe(false);
    expect(nav.hasAttribute("inert")).toBe(false);
    view.unmount();
  });

  it("keeps the links of an icon-collapsed sidebar on screen", () => {
    const view = render(
      <Sidebar defaultOpen={false} collapsible="icon">
        <a href="#inbox">Inbox</a>
      </Sidebar>,
    );
    const nav = element('[data-slot="sidebar-nav"]');
    expect(nav.hasAttribute("hidden")).toBe(false);
    expect(nav.hasAttribute("inert")).toBe(false);
    expect(element('[data-slot="sidebar"]').getAttribute("data-collapsible")).toBe("icon");
    view.unmount();
  });
});

describe("icon button", () => {
  it("hosts the real button and portals the host's glyph into it", () => {
    const onClick = vi.fn();
    const view = render(
      <IconButton label="Copy" onClick={onClick}>
        <svg data-icon="glyph" />
      </IconButton>,
    );
    const button = element('[data-slot="icon-button-wrapper"] button');
    expect(button.getAttribute("aria-label")).toBe("Copy");
    expect(button.querySelector('[data-icon="glyph"]')).not.toBeNull();
    expect(button.hasAttribute("disabled")).toBe(false);
    click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("takes the old onPress name as one gesture, not two", () => {
    const onPress = vi.fn();
    const view = render(<IconButton label="Copy" onPress={onPress} />);
    click(element('[data-slot="icon-button-wrapper"] button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("carries the pressed state of a toolbar toggle", () => {
    const view = render(<IconButton label="Bold" active />);
    expect(element('[data-slot="icon-button-wrapper"] button').getAttribute("aria-pressed")).toBe("true");
    view.unmount();
  });
});
