// The menu family, mounted: the panel, its rows, the submenu layer, the context
// point and the trigger button's composition.
//
// These are the behaviours a table test cannot see: which element the kernel's
// attributes land on, that a submenu is a second layer, that Escape closes the
// topmost panel, and that a chosen command returns focus to the trigger.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Schedule } from "@bevelo/core";
import { ContextMenu, createContextMenuController } from "../src/context-menu";
import { Menu } from "../src/menu-surface";
import { TriggerMenu, createTriggerMenuController } from "../src/trigger-menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom in this environment ships no PointerEvent, and the dismissals listen for
// `pointerdown`.
if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

/** A clock that never runs: a component that arms a delay cannot fire it. */
const idle: Schedule = () => ({ cancel() {} });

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
    throw new Error("no element for " + selector);
  }
  return found;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function escape(): void {
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
}

const ITEMS = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members", disabled: true },
  { id: "sep", label: "", kind: "separator" as const },
  {
    id: "project",
    label: "Project",
    kind: "group" as const,
    children: [{ id: "settings", label: "Settings" }],
  },
  { id: "bold", label: "Bold", kind: "checkbox" as const },
  {
    id: "help",
    label: "Help",
    kind: "submenu" as const,
    children: [{ id: "docs", label: "Documentation" }],
  },
];

afterEach(() => {
  active?.unmount();
  active = undefined;
  document.body.innerHTML = "";
});

describe("Menu", () => {
  it("renders inline where written and leaves outside dismissal to its host", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <section data-testid="shell">
        <input aria-label="Property name" />
        <Menu defaultOpen inline items={ITEMS} onOpenChange={onOpenChange} />
      </section>,
    );

    const menu = view.container.querySelector<HTMLElement>('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.style.position).toBe("");
    expect(menu?.querySelector('[data-menu-key="overview"]')?.textContent).toContain("Overview");

    act(() => {
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
      );
    });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("renders the panel, its rows and their ARIA", () => {
    const view = render(<Menu defaultOpen label="Actions" items={ITEMS} />);
    const panel = element('[role="menu"][data-slot="menu-content"]');
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.getAttribute("aria-label")).toBe("Actions");

    const overview = element('[data-menu-key="overview"]');
    expect(overview.getAttribute("role")).toBe("menuitem");
    expect(overview.getAttribute("data-part")).toBe("item");
    expect(overview.textContent).toContain("Overview");

    const members = element('[data-menu-key="members"]');
    expect(members.getAttribute("aria-disabled")).toBe("true");

    expect(element('[role="separator"]').getAttribute("data-slot")).toBe("menu-separator");
    expect(element('[role="group"]').getAttribute("aria-label")).toBe("Project");

    const bold = element('[data-menu-key="bold"]');
    expect(bold.getAttribute("role")).toBe("menuitemcheckbox");
    expect(bold.getAttribute("aria-checked")).toBe("false");
    expect(bold.querySelector('[data-part="indicator"]')).not.toBeNull();

    const help = element('[data-menu-key="help"]');
    expect(help.getAttribute("aria-haspopup")).toBe("menu");
    expect(help.getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("reports a chosen command and closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <Menu defaultOpen items={ITEMS} onSelect={onSelect} onOpenChange={onOpenChange} />,
    );
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.objectContaining({ reason: "select" }),
    );
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
    view.unmount();
  });

  it("toggles a checkbox row in place", () => {
    const view = render(<Menu defaultOpen closeOnSelect={false} items={ITEMS} />);
    const bold = element('[data-menu-key="bold"]');
    click(bold);
    expect(element('[data-menu-key="bold"]').getAttribute("aria-checked")).toBe("true");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    view.unmount();
  });

  it("reports a selection close without closing an inline root itself", () => {
    const onOpenChange = vi.fn();
    render(<Menu defaultOpen inline items={ITEMS} onOpenChange={onOpenChange} />);

    click(element('[data-menu-key="overview"]'));

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason: "select" }));
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(element('[role="menu"]').hidden).toBe(false);
  });

  it("closes only its submenu on a press outside an inline root", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <section>
        <button type="button" data-host-action="">
          Host action
        </button>
        <Menu defaultOpen inline items={ITEMS} onOpenChange={onOpenChange} />
      </section>,
    );
    click(element('[data-menu-key="help"]'));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("true");

    act(() => {
      view.container.querySelector("[data-host-action]")?.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
      );
    });

    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("false");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("opens a submenu as a second panel", () => {
    const view = render(<Menu defaultOpen items={ITEMS} />);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    click(element('[data-menu-key="help"]'));
    const panels = document.querySelectorAll<HTMLElement>('[role="menu"]');
    expect(panels).toHaveLength(2);
    const submenu = element('[data-menu-panel="help"]');
    expect(submenu.getAttribute("data-depth")).toBe("1");
    expect(submenu.querySelector('[data-menu-key="help/docs"]')).not.toBeNull();
    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("closes the topmost panel on Escape", () => {
    const view = render(<Menu defaultOpen items={ITEMS} />);
    click(element('[data-menu-key="help"]'));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
    escape();
    // The submenu left the chain; its node stays while its exit animation runs,
    // marked closed and ending (the same deferred removal the stylesheet gets).
    const submenu = element('[data-menu-panel="help"]');
    expect(submenu.getAttribute("data-state")).toBe("closed");
    expect(submenu.hasAttribute("data-ending-style")).toBe(true);
    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("false");
    escape();
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
    view.unmount();
  });

  it("returns focus to the panel's first row when it opens", () => {
    const view = render(<Menu items={ITEMS} />);
    // A closed panel renders no rows, so there is nothing to be focused.
    expect(document.activeElement).toBe(document.body);
    view.rerender(<Menu open items={ITEMS} />);
    // The focus request and the rows can land in different commits (the kernel
    // is told about the host's `open` in the update effect, after the render
    // that already asked for focus), so one flush lets the retry serve it.
    act(() => {});
    expect(document.activeElement).toBe(element('[data-menu-key="overview"]'));
    view.unmount();
  });

  it("highlights the focused row and walks typeahead from it", () => {
    const view = render(<Menu defaultOpen items={ITEMS} />);
    act(() => {
      element('[data-menu-key="overview"]').focus();
    });
    expect(element('[data-menu-key="overview"]').getAttribute("data-highlighted")).toBe("");
    act(() => {
      element('[role="menu"]').dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true }),
      );
    });
    // A row's key is its path, so a group's child is named through the group.
    expect(document.activeElement).toBe(element('[data-menu-key="project/settings"]'));
    expect(element('[data-menu-key="overview"]').hasAttribute("data-highlighted")).toBe(false);
    view.unmount();
  });

  it("positions the panel against a point anchor", () => {
    const view = render(<Menu defaultOpen items={ITEMS} anchor={{ x: 150, y: 100 }} />);
    const panel = element('[role="menu"]');
    expect(panel.style.marginLeft).toBe("150px");
    expect(panel.style.marginTop).toBe("108px");
    view.unmount();
  });

  it("positions the panel against the host's anchor", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const view = render(<Menu defaultOpen items={ITEMS} anchor={() => anchor} />);
    const panel = element('[role="menu"]');
    expect(panel.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel.style.marginTop).not.toBe("");
    anchor.remove();
    view.unmount();
  });

  it("opens from the host's context area at the pointer, with its reason", () => {
    const surface = document.createElement("div");
    document.body.append(surface);
    const onOpenChange = vi.fn();
    const view = render(
      <Menu items={ITEMS} contextTrigger={() => surface} onOpenChange={onOpenChange} />,
    );
    // The part hook and the closed state are written onto the host's element.
    expect(surface.getAttribute("data-slot")).toBe("menu-context-trigger");
    expect(surface.getAttribute("data-state")).toBe("closed");

    act(() => {
      surface.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 30,
          clientY: 40,
        }),
      );
    });
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "context-menu" }),
    );
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(surface.getAttribute("data-state")).toBe("open");
    // The point the pointer named is a real marker the positioner reads.
    expect(document.querySelector("[data-menu-point-anchor]")).not.toBeNull();
    surface.remove();
    view.unmount();
  });

  it("forwards className and data-* to the panel", () => {
    const view = render(
      <Menu defaultOpen items={ITEMS} className="host-menu" data-testid="menu" />,
    );
    const panel = element('[data-slot="menu-content"]');
    expect(panel.classList.contains("host-menu")).toBe(true);
    expect(panel.getAttribute("data-testid")).toBe("menu");
    view.unmount();
  });
});

describe("ContextMenu", () => {
  it("opens at the point and renders its items", () => {
    const view = render(<ContextMenu x={40} y={60} defaultOpen items={ITEMS} schedule={idle} />);
    const root = element('[data-slot="context-menu"]');
    expect(root.className).toBeDefined();
    const anchor = element('[data-slot="context-menu-anchor"]');
    expect(anchor.style.left).toBe("40px");
    expect(anchor.style.top).toBe("60px");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(element('[data-menu-key="overview"]')).not.toBeNull();
    view.unmount();
  });

  it("reports a chosen command then closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <ContextMenu defaultOpen items={ITEMS} schedule={idle} onSelect={onSelect} onOpenChange={onOpenChange} />,
    );
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(onOpenChange).toHaveBeenCalledWith(
      false,
      expect.objectContaining({ reason: "select" }),
    );
    view.unmount();
  });

  it("opens through the imperative api from a host handler", () => {
    const controller = createContextMenuController();
    const view = render(<ContextMenu items={ITEMS} schedule={idle} controller={controller} />);
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
    act(() => {
      controller.openAt(70, 80);
    });
    expect(element('[data-slot="context-menu-anchor"]').style.left).toBe("70px");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(controller.point()).toEqual({ x: 70, y: 80 });
    view.unmount();
  });

  it("moves the anchor when the host names a new point", () => {
    const view = render(<ContextMenu x={10} y={20} items={ITEMS} schedule={idle} />);
    expect(element('[data-slot="context-menu-anchor"]').style.left).toBe("10px");
    view.rerender(<ContextMenu x={80} y={90} items={ITEMS} schedule={idle} />);
    const anchor = element('[data-slot="context-menu-anchor"]');
    expect(anchor.style.left).toBe("80px");
    expect(anchor.style.top).toBe("90px");
    view.unmount();
  });
});

describe("TriggerMenu", () => {
  it("renders the trigger and opens the panel from it", () => {
    const view = render(<TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} />);
    const button = element("button");
    expect(button.textContent).toBe("Actions");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.id).not.toBe("");

    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("true");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    view.unmount();
  });

  it("closes on a chosen command and returns focus to the trigger", () => {
    const onSelect = vi.fn();
    const view = render(
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} onSelect={onSelect} />,
    );
    const button = element("button");
    click(button);
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(element("button"));
    view.unmount();
  });

  it("closes on Escape and returns focus to the trigger", () => {
    const view = render(<TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} />);
    element("button").focus();
    click(element("button"));
    expect(element("button").getAttribute("aria-expanded")).toBe("true");
    escape();
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(element("button"));
    view.unmount();
  });

  it("drives its open state and focus through a controller", () => {
    const controller = createTriggerMenuController();
    const view = render(
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} controller={controller} />,
    );
    expect(controller.isOpen()).toBe(false);
    act(() => controller.open());
    expect(element("button").getAttribute("aria-expanded")).toBe("true");
    act(() => controller.close());
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    act(() => controller.toggle());
    expect(controller.isOpen()).toBe(true);
    act(() => controller.focus());
    expect(document.activeElement).toBe(element("button"));
    view.unmount();
    expect(() => controller.isOpen()).toThrow(/not mounted/);
  });

  it("never opens while disabled, and still closes", () => {
    const view = render(
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} defaultOpen disabled />,
    );
    const button = element("button");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    // A disabled trigger closes an open panel (a stuck panel is worse).
    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });
});
