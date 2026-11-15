// The compound menu: JSX parts become the core menu's item model, and the one
// open boolean drives both the trigger and the panel.
//
// These tests are about the seam: what the parts contribute (nothing but the
// trigger), what the root reads out of the tree, and that the open value the
// host sets is the same value aria-expanded and the panel show.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemGroup,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "../src/compound/menu";
import type { MenuProps } from "../src/compound/menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    async rerender(next: ReactNode) {
      await act(async () => {
        root.render(next);
      });
      await settle();
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

/** A press on the real DOM element, awaited until the kit has flushed. */
async function press(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await settle();
}

function trigger(): HTMLButtonElement {
  const element = container?.querySelector("button");
  if (!element) {
    throw new Error("no trigger button rendered");
  }
  return element;
}

/** The root panel, not a submenu panel (submenus carry data-depth). */
function panel(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="menu"]:not([data-depth])');
  if (!element) {
    throw new Error("no menu panel");
  }
  return element;
}

function panelOpen(): boolean {
  return !panel().hasAttribute("hidden") && panel().getAttribute("data-state") === "open";
}

function item(value: string): HTMLElement {
  const element = panel().querySelector<HTMLElement>(`[data-value="${value}"]`);
  if (!element) {
    throw new Error(`no item "${value}" in the open panel`);
  }
  return element;
}

function labelOf(value: string): string | null | undefined {
  return item(value).querySelector("[data-menu-label]")?.textContent;
}

/** The standard tree from the spec: a group, a separator and a submenu. */
function Sample(props: Partial<MenuProps> = {}) {
  return (
    <Menu onAction={props.onAction} {...props}>
      <MenuTrigger>Open menu</MenuTrigger>
      <MenuContent>
        <MenuGroup label="Project">
          <MenuItem value="overview">Overview</MenuItem>
          <MenuItem value="members" disabled>
            Members
          </MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger value="help">Help</MenuSubTrigger>
          <MenuSubContent>
            <MenuItem value="docs">Documentation</MenuItem>
          </MenuSubContent>
        </MenuSub>
      </MenuContent>
    </Menu>
  );
}

afterEach(() => {
  // The kit's portal root outlives body.innerHTML: an unmounted menu's panel
  // stays under it, and the next layerRoot() call re-appends the same detached
  // root with those stale children. Empty it, so each test sees only its own
  // panel (and document.querySelectorAll counts are meaningful).
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-kit-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

describe("MenuTrigger", () => {
  it("renders a real button with the menu trigger's ARIA state", () => {
    const view = render(<Sample />);
    const button = trigger();
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe("Open menu");
    view.unmount();
  });

  it("opens the panel when pressed and flips aria-expanded", async () => {
    const view = render(<Sample />);
    expect(panelOpen()).toBe(false);
    await press(trigger());
    expect(panelOpen()).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(trigger().dataset["state"]).toBe("open");
    view.unmount();
  });

  it("forwards className and runs its own onClick after the toggle", async () => {
    const onClick = vi.fn();
    const view = render(
      <Menu>
        <MenuTrigger className="pill" onClick={onClick}>
          Open
        </MenuTrigger>
        <MenuContent>
          <MenuItem value="a">A</MenuItem>
        </MenuContent>
      </Menu>,
    );
    const button = trigger();
    expect(button.className).toBe("pill");
    await press(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    // Chained, not replaced: the menu still opened.
    expect(panelOpen()).toBe(true);
    view.unmount();
  });

  it("announces a disabled trigger and refuses to open", async () => {
    const view = render(
      <Menu>
        <MenuTrigger disabled>Open</MenuTrigger>
        <MenuContent>
          <MenuItem value="a">A</MenuItem>
        </MenuContent>
      </Menu>,
    );
    const button = trigger();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.dataset["disabled"]).toBe("");
    await press(button);
    expect(panelOpen()).toBe(false);
    view.unmount();
  });
});

describe("reading the parts", () => {
  it("builds a group, a separator and the two commands", async () => {
    const view = render(<Sample />);
    await press(trigger());
    const group = panel().querySelector('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("Project");
    expect(panel().querySelectorAll('[role="separator"]')).toHaveLength(1);
    expect(labelOf("overview")).toBe("Overview");
    expect(labelOf("members")).toBe("Members");
    expect(item("members").getAttribute("aria-disabled")).toBe("true");
    expect(item("overview").getAttribute("aria-disabled")).toBeNull();
    view.unmount();
  });

  it("flattens a JSX label to its text", async () => {
    const view = render(
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuGroup>
            <MenuGroupLabel>
              Pr<strong>oj</strong>ect
            </MenuGroupLabel>
            <MenuItem value="bold">
              <strong>Bold</strong> text
            </MenuItem>
          </MenuGroup>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    expect(panel().querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Project");
    expect(labelOf("bold")).toBe("Bold text");
    view.unmount();
  });

  it("reads fragments, arrays and MenuItemGroup, and ignores unknown children", async () => {
    const view = render(
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          {/* a host wrapper the model cannot represent: ignored silently */}
          <div data-ignored="">
            <MenuItem value="nested">Nested</MenuItem>
          </div>
          <>
            <MenuItem value="one">One</MenuItem>
            {[
              <MenuItem key="two" value="two">
                Two
              </MenuItem>,
              false,
            ]}
          </>
          <MenuItemGroup label="More">
            <MenuItem value="three">Three</MenuItem>
          </MenuItemGroup>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    expect(labelOf("one")).toBe("One");
    expect(labelOf("two")).toBe("Two");
    expect(labelOf("three")).toBe("Three");
    expect(panel().querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("More");
    expect(panel().querySelector("[data-value='nested']")).toBeNull();
    expect(container?.querySelector("[data-ignored]")).toBeNull();
    view.unmount();
  });

  it("renders a shortcut hint next to the label", async () => {
    const view = render(
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuItem value="save" shortcut="Cmd+S">
            Save
          </MenuItem>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    expect(item("save").querySelector("[data-menu-shortcut]")?.textContent).toBe("Cmd+S");
    view.unmount();
  });
});

describe("actions", () => {
  it("reports the value through onAction and closes the panel", async () => {
    const onAction = vi.fn();
    const view = render(<Sample onAction={onAction} />);
    await press(trigger());
    await press(item("overview"));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("overview");
    expect(panelOpen()).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("does not activate a disabled command", async () => {
    const onAction = vi.fn();
    const view = render(<Sample onAction={onAction} />);
    await press(trigger());
    await press(item("members"));
    expect(onAction).not.toHaveBeenCalled();
    expect(panelOpen()).toBe(true);
    view.unmount();
  });

  it("keeps the panel open when closeOnSelect is false", async () => {
    const onAction = vi.fn();
    const view = render(
      <Menu onAction={onAction} closeOnSelect={false}>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuItem value="a">A</MenuItem>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    await press(item("a"));
    expect(onAction).toHaveBeenCalledWith("a");
    expect(panelOpen()).toBe(true);
    view.unmount();
  });

  it("reports the uncontrolled open value through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample onOpenChange={onOpenChange} />);
    await press(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await press(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panelOpen()).toBe(false);
    view.unmount();
  });
});

describe("controlled open", () => {
  it("shows the panel the host asked for and ignores its own request", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Sample open={false} onOpenChange={onOpenChange} />);
    expect(panelOpen()).toBe(false);
    await press(trigger());
    expect(onOpenChange).toHaveBeenCalledWith(true);
    // Controlled: the request alone must not change what is on screen.
    expect(panelOpen()).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    await view.rerender(<Sample open onOpenChange={onOpenChange} />);
    expect(panelOpen()).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    await view.rerender(<Sample open={false} onOpenChange={onOpenChange} />);
    expect(panelOpen()).toBe(false);
    view.unmount();
  });
});

describe("defaultOpen", () => {
  it("renders the open panel without interaction", async () => {
    const view = render(<Sample defaultOpen />);
    await settle();
    expect(panelOpen()).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(labelOf("overview")).toBe("Overview");
    view.unmount();
  });
});

describe("submenus", () => {
  it("opens a submenu from its trigger and renders its commands", async () => {
    const view = render(<Sample />);
    await press(trigger());
    expect(item("help").getAttribute("aria-haspopup")).toBe("menu");
    expect(item("help").getAttribute("aria-expanded")).toBe("false");
    await press(item("help"));
    const submenu = document.querySelector<HTMLElement>('[role="menu"][data-depth="1"]');
    expect(submenu).not.toBeNull();
    expect(submenu?.getAttribute("aria-label")).toBe("Help");
    const docs = submenu?.querySelector<HTMLElement>('[data-value="docs"]');
    expect(docs?.querySelector("[data-menu-label]")?.textContent).toBe("Documentation");
    expect(item("help").getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });
});

describe("checkbox and radio items", () => {
  it("reports a checkbox item as menuitemcheckbox and toggles its state", async () => {
    const onAction = vi.fn();
    const view = render(
      <Menu onAction={onAction} closeOnSelect={false}>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuItem kind="checkbox" value="bold">
            Bold
          </MenuItem>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    const checkbox = item("bold");
    expect(checkbox.getAttribute("role")).toBe("menuitemcheckbox");
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    await press(checkbox);
    expect(onAction).toHaveBeenCalledWith("bold");
    expect(item("bold").getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("reports radio items as menuitemradio and keeps one selected", async () => {
    const view = render(
      <Menu closeOnSelect={false}>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuGroup label="Size">
            <MenuItem kind="radio" value="small">
              Small
            </MenuItem>
            <MenuItem kind="radio" value="large">
              Large
            </MenuItem>
          </MenuGroup>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    expect(item("small").getAttribute("role")).toBe("menuitemradio");
    await press(item("small"));
    expect(item("small").getAttribute("aria-checked")).toBe("true");
    expect(item("large").getAttribute("aria-checked")).toBe("false");
    await press(item("large"));
    expect(item("small").getAttribute("aria-checked")).toBe("false");
    expect(item("large").getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("keeps a host-supplied checked value", async () => {
    const view = render(
      <Menu closeOnSelect={false}>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuItem kind="checkbox" value="pinned" checked>
            Pinned
          </MenuItem>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    const pinned = item("pinned");
    expect(pinned.getAttribute("aria-checked")).toBe("true");
    await press(pinned);
    expect(item("pinned").getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });
});

describe("no DOM from the parts", () => {
  it("renders only the trigger and the panel element", async () => {
    const view = render(<Sample />);
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    expect(container?.querySelectorAll("[data-menu-label]")).toHaveLength(0);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    expect(panel().hasAttribute("hidden")).toBe(true);
    expect(document.body.textContent).not.toContain("Overview");

    await press(trigger());
    await press(trigger());
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    view.unmount();
  });
});
