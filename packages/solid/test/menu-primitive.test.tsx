// The Solid menu family, mounted: the panel, its rows, the submenu layer, the
// context point and the trigger button's composition.
//
// Solid runs a component body once, so these tests also pin the reactive seams:
// a closed panel follows the host's `open` signal, a host `x`/`y` signal moves
// the anchor, and a submenu row opens a second real panel.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Schedule } from "@ui-kit/core";
import { ContextMenu } from "../src/context-menu";
import { Menu } from "../src/menu";
import { TriggerMenu } from "../src/trigger-menu";
import type { TriggerMenuHandle } from "../src/trigger-menu";

/** A clock that never runs: a component that arms a delay cannot fire it. */
const idle: Schedule = () => ({ cancel() {} });

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("no element for " + selector);
  }
  return found;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function escape(): void {
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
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

describe("Menu", () => {
  it("renders the panel, its rows and their ARIA", () => {
    renderView(() => <Menu defaultOpen label="Actions" items={ITEMS} />);
    const panel = element('[role="menu"][data-slot="menu-content"]');
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.getAttribute("aria-label")).toBe("Actions");

    const overview = element('[data-menu-key="overview"]');
    expect(overview.getAttribute("role")).toBe("menuitem");
    expect(overview.getAttribute("data-part")).toBe("item");
    expect(overview.textContent).toContain("Overview");
    expect(element('[data-menu-key="members"]').getAttribute("aria-disabled")).toBe("true");
    expect(element('[role="separator"]').getAttribute("data-slot")).toBe("menu-separator");
    expect(element('[role="group"]').getAttribute("aria-label")).toBe("Project");

    const bold = element('[data-menu-key="bold"]');
    expect(bold.getAttribute("role")).toBe("menuitemcheckbox");
    expect(bold.getAttribute("aria-checked")).toBe("false");
    expect(bold.querySelector('[data-part="indicator"]')).not.toBeNull();

    const help = element('[data-menu-key="help"]');
    expect(help.getAttribute("aria-haspopup")).toBe("menu");
    expect(help.getAttribute("aria-expanded")).toBe("false");
  });

  it("reports a chosen command and closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    renderView(() => (
      <Menu defaultOpen items={ITEMS} onSelect={onSelect} onOpenChange={onOpenChange} />
    ));
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.objectContaining({ reason: "select" }),
    );
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
  });

  it("follows the host's controlled open signal", () => {
    const [open, setOpen] = createSignal(false);
    renderView(() => <Menu open={open()} items={ITEMS} />);
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
    expect(document.querySelector('[data-menu-key="overview"]')).toBeNull();
    setOpen(true);
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(element('[data-menu-key="overview"]')).not.toBeNull();
    setOpen(false);
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
  });

  it("toggles a checkbox row in place", () => {
    renderView(() => <Menu defaultOpen closeOnSelect={false} items={ITEMS} />);
    click(element('[data-menu-key="bold"]'));
    expect(element('[data-menu-key="bold"]').getAttribute("aria-checked")).toBe("true");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
  });

  it("opens a submenu as a second panel", () => {
    renderView(() => <Menu defaultOpen items={ITEMS} />);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    click(element('[data-menu-key="help"]'));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
    const submenu = element('[data-menu-panel="help"]');
    expect(submenu.getAttribute("data-depth")).toBe("1");
    expect(submenu.querySelector('[data-menu-key="help/docs"]')).not.toBeNull();
    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("true");
  });

  it("closes the topmost panel on Escape", () => {
    renderView(() => <Menu defaultOpen items={ITEMS} />);
    click(element('[data-menu-key="help"]'));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
    escape();
    const submenu = element('[data-menu-panel="help"]');
    expect(submenu.getAttribute("data-state")).toBe("closed");
    expect(submenu.hasAttribute("data-ending-style")).toBe(true);
    expect(element('[data-menu-key="help"]').getAttribute("aria-expanded")).toBe("false");
    escape();
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
  });

  it("opens from the host's context area at the pointer, with its reason", () => {
    const surface = document.createElement("div");
    document.body.append(surface);
    const onOpenChange = vi.fn();
    renderView(() => (
      <Menu items={ITEMS} contextTrigger={() => surface} onOpenChange={onOpenChange} />
    ));
    expect(surface.getAttribute("data-slot")).toBe("menu-context-trigger");
    expect(surface.getAttribute("data-state")).toBe("closed");
    surface.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: 30,
        clientY: 40,
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "context-menu" }),
    );
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(surface.getAttribute("data-state")).toBe("open");
    expect(document.querySelector("[data-menu-point-anchor]")).not.toBeNull();
    surface.remove();
  });

  it("forwards class and data-* to the panel", () => {
    renderView(() => (
      <Menu defaultOpen items={ITEMS} class="host-menu" data-testid="menu" />
    ));
    const panel = element('[data-slot="menu-content"]');
    expect(panel.classList.contains("host-menu")).toBe(true);
    expect(panel.getAttribute("data-testid")).toBe("menu");
  });
});

describe("ContextMenu", () => {
  it("opens at the point and renders its items", () => {
    renderView(() => (
      <ContextMenu x={40} y={60} defaultOpen items={ITEMS} schedule={idle} />
    ));
    const anchor = element('[data-slot="context-menu-anchor"]');
    expect(anchor.style.left).toBe("40px");
    expect(anchor.style.top).toBe("60px");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(element('[data-menu-key="overview"]')).not.toBeNull();
  });

  it("moves the anchor when the host's point signals change", () => {
    const [point, setPoint] = createSignal({ x: 10, y: 20 });
    renderView(() => (
      <ContextMenu x={point().x} y={point().y} items={ITEMS} schedule={idle} />
    ));
    expect(element('[data-slot="context-menu-anchor"]').style.left).toBe("10px");
    setPoint({ x: 80, y: 90 });
    const anchor = element('[data-slot="context-menu-anchor"]');
    expect(anchor.style.left).toBe("80px");
    expect(anchor.style.top).toBe("90px");
  });

  it("opens through the imperative api from a host handler", () => {
    let handle = null as { api: { openAt(x: number, y: number): void; point(): { x: number; y: number } } } | null;
    renderView(() => (
      <ContextMenu
        items={ITEMS}
        schedule={idle}
        ref={(next: unknown) => {
          handle = next as typeof handle;
        }}
      />
    ));
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("closed");
    handle?.api.openAt(70, 80);
    expect(element('[data-slot="context-menu-anchor"]').style.left).toBe("70px");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
    expect(handle?.api.point()).toEqual({ x: 70, y: 80 });
  });

  it("reports a chosen command then closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    renderView(() => (
      <ContextMenu
        defaultOpen
        items={ITEMS}
        schedule={idle}
        onSelect={onSelect}
        onOpenChange={onOpenChange}
      />
    ));
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("TriggerMenu", () => {
  it("renders the trigger and opens the panel from it", () => {
    renderView(() => (
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} />
    ));
    const button = element("button");
    expect(button.textContent).toBe("Actions");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.id).not.toBe("");

    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("true");
    expect(element('[role="menu"]').getAttribute("data-state")).toBe("open");
  });

  it("closes on a chosen command and returns focus to the trigger", () => {
    const onSelect = vi.fn();
    renderView(() => (
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} onSelect={onSelect} />
    ));
    const button = element("button");
    click(button);
    click(element('[data-menu-key="overview"]'));
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(element("button"));
  });

  it("never opens while disabled, and still closes", () => {
    renderView(() => (
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} defaultOpen disabled />
    ));
    const button = element("button");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(element("button").getAttribute("aria-expanded")).toBe("false");
  });

  it("falls back to the default trigger label and panel name", () => {
    renderView(() => <TriggerMenu items={ITEMS} schedule={idle} defaultOpen />);
    expect(element("button").textContent).toBe("Menu");
    expect(element('[role="menu"]').getAttribute("aria-label")).toBe("Menu");
  });

  it("uses an explicit panel label instead of the trigger text", () => {
    renderView(() => (
      <TriggerMenu triggerLabel="Actions" label="Project actions" items={ITEMS} schedule={idle} defaultOpen />
    ));
    expect(element('[role="menu"]').getAttribute("aria-label")).toBe("Project actions");
  });

  it("exposes its imperative handle through a callback ref", () => {
    const handles: TriggerMenuHandle[] = [];
    renderView(() => (
      <TriggerMenu
        triggerLabel="Actions"
        items={ITEMS}
        schedule={idle}
        ref={(next: TriggerMenuHandle) => {
          handles.push(next);
        }}
      />
    ));
    const handle = handles[0];
    expect(handle).toBeDefined();
    expect(handle?.api.isOpen()).toBe(false);
    handle?.api.open();
    expect(handle?.api.isOpen()).toBe(true);
    expect(handle?.api.menu()).not.toBeNull();
    handle?.api.close();
    expect(handle?.api.isOpen()).toBe(false);
    handle?.api.toggle();
    expect(handle?.api.isOpen()).toBe(true);
    handle?.api.focus();
    expect(document.activeElement).toBe(element("button"));
  });

  it("exposes its imperative handle through a ref object", () => {
    const box: { current: TriggerMenuHandle | null } = { current: null };
    renderView(() => (
      <TriggerMenu triggerLabel="Actions" items={ITEMS} schedule={idle} ref={box} />
    ));
    expect(box.current).not.toBeNull();
    expect(box.current?.api.isOpen()).toBe(false);
  });

  it("does not reopen through the imperative api while disabled", () => {
    const handles: TriggerMenuHandle[] = [];
    renderView(() => (
      <TriggerMenu
        triggerLabel="Actions"
        items={ITEMS}
        schedule={idle}
        disabled
        ref={(next: TriggerMenuHandle) => {
          handles.push(next);
        }}
      />
    ));
    const handle = handles[0];
    handle?.api.open();
    expect(handle?.api.isOpen()).toBe(false);
  });
});
