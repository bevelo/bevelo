// The compound menu: JSX parts become the core menu's item model, and the one
// open boolean drives both the trigger and the panel.
//
// These tests are about the seam: what the parts contribute (nothing but the
// trigger), what the root reads out of the tree, and that the open value the
// host sets is the same value aria-expanded and the panel show.
//
// The final sections cover the `render` escape hatch on the compound families:
// the same (props, state) contract every wrapper's `render` offers (see
// primitive.test.tsx), on the elements the compound layer owns - the triggers
// and the button group. There is one section per family.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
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
} from "../src/menu";
import type { MenuProps } from "../src/menu";
import type { Schedule } from "@bevelo/core";
import { ButtonGroup } from "../src/button-group";
import { Popover, PopoverContent, PopoverTrigger } from "../src/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";
import type { PartElementProps, PrimitiveState } from "../src/primitive";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

/**
 * jsdom cannot answer a media query, and the kit's tooltip gates its affordance
 * on the platform foundation's input profile: `inputProfile(snapshot).hovers` is
 * false where the primary pointer is coarse and nothing can hover. These tests
 * reach the trigger with a mouse (focus, pointerenter), so the environment states
 * one — the same declaration compound-overlays.test.tsx makes.
 */
function stubMousePointer(): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes("hover") || query.includes("pointer: fine"),
      media: query,
      onchange: null,
      addListener: () => { },
      removeListener: () => { },
      addEventListener: () => { },
      removeEventListener: () => { },
      dispatchEvent: () => false,
    }),
  });
}

beforeEach(() => {
  stubMousePointer();
});

afterEach(() => {
  // The kit's portal root outlives body.innerHTML: an unmounted menu's panel
  // stays under it, and the next layerRoot() call re-appends the same detached
  // root with those stale children. Empty it, so each test sees only its own
  // panel (and document.querySelectorAll counts are meaningful).
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
  delete (window as { matchMedia?: unknown }).matchMedia;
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
  it("renders inline content where written", async () => {
    const view = render(
      <section data-shell="">
        <input aria-label="Property name" />
        <Menu defaultOpen>
          <MenuContent inline>
            <MenuItem value="filter">Filter</MenuItem>
            <MenuItem value="sort">Sort</MenuItem>
          </MenuContent>
        </Menu>
      </section>,
    );
    await settle();

    const shell = view.container.querySelector<HTMLElement>("[data-shell]");
    const menu = shell?.querySelector<HTMLElement>('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.style.position).toBe("");
    expect(menu?.querySelector('[data-value="filter"]')?.textContent).toContain("Filter");
    view.unmount();
  });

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

  it("reads fragments, arrays, MenuItemGroup and parts inside other elements", async () => {
    const view = render(
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          {/* a host wrapper: its parts count, its own markup stays out of the page */}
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
    expect(labelOf("nested")).toBe("Nested");
    expect(container?.querySelector("[data-ignored]")).toBeNull();
    view.unmount();
  });

  it("renders a shortcut hint next to the label, spelled for the platform", async () => {
    const view = render(
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuItem value="save" shortcut="mod+s">
            Save
          </MenuItem>
        </MenuContent>
      </Menu>,
    );
    await press(trigger());
    expect(item("save").querySelector("[data-menu-shortcut]")?.textContent).toBe("Ctrl+S");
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
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    await press(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: expect.any(String) }));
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
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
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

// ---------------------------------------------------------------------------
// `render` on the compound families
// ---------------------------------------------------------------------------

/** What a render function saw, captured for assertions. */
type Seen = { props: PartElementProps<PrimitiveState>; state: PrimitiveState };

/** The bubble a tooltip renders, found by role. */
function tooltipBubble(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="tooltip"]');
  if (!element) {
    throw new Error("no tooltip bubble");
  }
  return element;
}

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
  pending(): { run: () => void; delay: number; cancelled: boolean }[];
}

/** A clock the tooltip's delays run on, exactly as compound-overlays.test.tsx does. */
function manualScheduler(): ManualScheduler {
  const jobs: { run: () => void; delay: number; cancelled: boolean }[] = [];
  return {
    jobs,
    schedule(run, delay) {
      const job = { run, delay, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    },
    pending() {
      return jobs.filter((job) => !job.cancelled);
    },
  };
}

describe("render on MenuTrigger", () => {
  function MenuWithRender(render: (props: PartElementProps, state: PrimitiveState) => ReactNode) {
    return (
      <Menu>
        <MenuTrigger render={render}>Open menu</MenuTrigger>
        <MenuContent>
          <MenuItem value="overview">Overview</MenuItem>
        </MenuContent>
      </Menu>
    );
  }

  it("receives the kit's props and state, and the host's element replaces the button", async () => {
    let seen: Seen | undefined;
    const view = render(
      MenuWithRender((props, state) => {
        seen = { props, state };
        return <a data-anchor="" {...props} />;
      }),
    );
    expect(container?.querySelector("button")).toBeNull();
    const anchor = container?.querySelector<HTMLAnchorElement>("[data-anchor]");
    expect(anchor?.tagName).toBe("A");
    expect(anchor?.getAttribute("aria-haspopup")).toBe("menu");
    expect(anchor?.getAttribute("aria-expanded")).toBe("false");
    expect(anchor?.getAttribute("data-state")).toBe("closed");
    // The trigger's children travel with the props, like the wrapper render path.
    expect(anchor?.textContent).toBe("Open menu");
    // What the function was handed, not only what reached the DOM.
    expect(seen?.props["aria-haspopup"]).toBe("menu");
    expect(seen?.props["aria-expanded"]).toBe("false");
    expect(seen?.props["data-state"]).toBe("closed");
    expect(seen?.props["type"]).toBe("button");
    expect(typeof seen?.props["ref"]).toBe("function");
    expect(typeof seen?.props["onClick"]).toBe("function");
    expect(seen?.state.state).toBe("closed");
    expect(seen?.state.open).toBe(false);
    expect(seen?.state.expanded).toBe(false);
    expect(seen?.state.disabled).toBe(false);

    await press(anchor as Element);
    expect(panelOpen()).toBe(true);
    expect(anchor?.getAttribute("aria-expanded")).toBe("true");
    expect(anchor?.getAttribute("data-state")).toBe("open");
    expect(seen?.state.open).toBe(true);
    view.unmount();
  });

  it("keeps keyboard activation by handing the host a real button", async () => {
    const view = render(
      MenuWithRender((props) => <button data-anchor="" {...props} />),
    );
    const button = container?.querySelector<HTMLButtonElement>("[data-anchor]");
    expect(button?.tagName).toBe("BUTTON");
    expect(button?.getAttribute("type")).toBe("button");
    // A browser turns Enter/Space on a focused button into a click; jsdom does
    // not implement that activation behaviour, so the test dispatches the click
    // the user agent would produce for the same key press.
    await act(async () => {
      button?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await press(button as Element);
    expect(panelOpen()).toBe(true);
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("announces a disabled trigger through the props and refuses to open", async () => {
    let seen: Seen | undefined;
    const view = render(
      <Menu>
        <MenuTrigger
          disabled
          render={(props, state) => {
            seen = { props, state };
            return <button data-anchor="" {...props} />;
          }}
        >
          Open
        </MenuTrigger>
        <MenuContent>
          <MenuItem value="overview">Overview</MenuItem>
        </MenuContent>
      </Menu>,
    );
    const button = container?.querySelector<HTMLElement>("[data-anchor]");
    expect(button?.getAttribute("aria-disabled")).toBe("true");
    expect(button?.getAttribute("data-disabled")).toBe("");
    expect(seen?.state.disabled).toBe(true);
    await press(button as Element);
    expect(panelOpen()).toBe(false);
    expect(button?.getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("renders the same trigger button when render is absent", () => {
    const view = render(<Sample />);
    const button = trigger();
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    expect(container?.querySelector("a")).toBeNull();
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("data-state")).toBe("closed");
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    expect(button.hasAttribute("data-disabled")).toBe(false);
    view.unmount();
  });
});

describe("render on ButtonGroup", () => {
  it("replaces the container element with the group's props and state", () => {
    let seen: Seen | undefined;
    const view = render(
      <ButtonGroup
        label="Text style"
        orientation="vertical"
        attached={false}
        className="toolbar"
        data-test-group=""
        render={(props, state) => {
          seen = { props, state };
          return <ul data-layout="" {...props} />;
        }}
      >
        <button data-child="">Bold</button>
      </ButtonGroup>,
    );
    expect(container?.querySelector("div")).toBeNull();
    const group = container?.querySelector<HTMLElement>("[data-layout]");
    expect(group?.tagName).toBe("UL");
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("aria-label")).toBe("Text style");
    expect(group?.getAttribute("aria-orientation")).toBe("vertical");
    // attached={false} drops the flag rather than writing "false".
    expect(group?.hasAttribute("data-attached")).toBe(false);
    expect(group?.className).toBe("toolbar");
    expect(group?.getAttribute("data-test-group")).toBe("");
    // The children travel with the props, as they do for a wrapper's render.
    expect(group?.querySelector("[data-child]")?.textContent).toBe("Bold");
    expect(seen?.state["orientation"]).toBe("vertical");
    expect(seen?.state["attached"]).toBe(false);
    expect(seen?.state.open).toBe(false);
    view.unmount();
  });

  it("renders the same div when render is absent", () => {
    const view = render(
      <ButtonGroup label="Text style" attached>
        <button>Bold</button>
      </ButtonGroup>,
    );
    const group = container?.querySelector<HTMLElement>("div");
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("aria-label")).toBe("Text style");
    expect(group?.getAttribute("aria-orientation")).toBe("horizontal");
    expect(group?.getAttribute("data-attached")).toBe("");
    expect(container?.querySelector("ul")).toBeNull();
    view.unmount();
  });
});

describe("render on the popover trigger", () => {
  it("renders the host's element and keeps the panel's control attributes current", async () => {
    let seen: Seen | undefined;
    const view = render(
      <Popover>
        <PopoverTrigger
          render={(props, state) => {
            seen = { props, state };
            return <button data-anchor="" {...props}>Details</button>;
          }}
        />
        <PopoverContent label="Details">
          <p>Body</p>
        </PopoverContent>
      </Popover>,
    );
    // No element of the kit's own: the trigger is the render function's.
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    const button = container?.querySelector<HTMLElement>("[data-anchor]");
    expect(button?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button?.getAttribute("aria-expanded")).toBe("false");
    // The trigger points at its panel only while the panel is open.
    expect(button?.hasAttribute("aria-controls")).toBe(false);
    expect(seen?.props["aria-haspopup"]).toBe("dialog");
    expect(seen?.state.open).toBe(false);
    expect(typeof seen?.props["ref"]).toBe("function");

    // Enter on the focused trigger is a click in a browser; jsdom implements no
    // user-agent activation, so the test dispatches the click it would produce.
    await act(async () => {
      button?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await press(button as Element);
    const controls = button?.getAttribute("aria-controls") ?? "";
    expect(document.getElementById(controls)?.hasAttribute("hidden")).toBe(false);
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    expect(button?.getAttribute("data-state")).toBe("open");
    expect(seen?.state.open).toBe(true);
    expect(seen?.props["aria-expanded"]).toBe("true");
    view.unmount();
  });

  it("rejects a child element and render together", () => {
    expect(() =>
      render(
        <Popover>
          <PopoverTrigger render={() => <button />}>
            <button>Details</button>
          </PopoverTrigger>
          <PopoverContent>Body</PopoverContent>
        </Popover>,
      ),
    ).toThrow(/either one child element or render/);
  });

  it("keeps the host's child as the trigger when render is absent", () => {
    const view = render(
      <Popover>
        <PopoverTrigger>
          <button data-anchor="">Details</button>
        </PopoverTrigger>
        <PopoverContent>Body</PopoverContent>
      </Popover>,
    );
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    // Cloned in place: nothing wraps the host's element.
    expect(container?.querySelector("[data-anchor]")?.parentElement).toBe(container);
    expect(container?.querySelector("[data-anchor]")?.getAttribute("aria-haspopup")).toBe(
      "dialog",
    );
    view.unmount();
  });
});

describe("render on the tooltip trigger", () => {
  it("renders the host's element and keeps aria-describedby current while open", async () => {
    const scheduler = manualScheduler();
    let seen: Seen | undefined;
    const view = render(
      <Tooltip content="Copy to clipboard" schedule={scheduler.schedule}>
        <TooltipTrigger
          render={(props, state) => {
            seen = { props, state };
            return (
              <button data-anchor="" {...props}>
                Copy
              </button>
            );
          }}
        />
        <TooltipContent>Copy to clipboard</TooltipContent>
      </Tooltip>,
    );
    const button = container?.querySelector<HTMLElement>("[data-anchor]");
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    // Closed: nothing to describe yet, and the state says so.
    expect(seen?.props["aria-describedby"]).toBeUndefined();
    expect(seen?.state.open).toBe(false);
    expect(button?.getAttribute("aria-describedby")).toBeNull();

    // Resting the pointer on the trigger opens it after the delay.
    await act(async () => {
      button?.dispatchEvent(new Event("pointerenter"));
    });
    await settle();
    const job = scheduler.pending()[0];
    expect(job).toBeDefined();
    await act(async () => {
      job?.run();
    });
    await settle();
    expect(seen?.state.open).toBe(true);
    expect(seen?.props["aria-describedby"]).toBe(tooltipBubble().id);
    expect(button?.getAttribute("aria-describedby")).toBe(tooltipBubble().id);
    view.unmount();
  });

  it("uses render as the anchor when a child element is also present", () => {
    const view = render(
      <Tooltip content="Help">
        <TooltipTrigger render={() => <button data-anchor="" />}>
          <button>Help</button>
        </TooltipTrigger>
      </Tooltip>,
    );
    expect(view.container.querySelectorAll("button")).toHaveLength(1);
    expect(view.container.querySelector("button")?.hasAttribute("data-anchor")).toBe(true);
    view.unmount();
  });

  it("keeps the host's child as the trigger when render is absent", () => {
    const view = render(
      <Tooltip content="Help">
        <TooltipTrigger>
          <button data-anchor="">Help</button>
        </TooltipTrigger>
      </Tooltip>,
    );
    expect(container?.querySelectorAll("button")).toHaveLength(1);
    // Cloned in place: nothing wraps the host's element.
    expect(container?.querySelector("[data-anchor]")?.parentElement).toBe(container);
    view.unmount();
  });
});
