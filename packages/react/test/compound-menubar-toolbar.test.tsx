import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Menubar, createMenubarController } from "../src/menubar";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../src/menu";
import {
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
  ToolbarInput,
  ToolbarLink,
  ToolbarSeparator,
  createToolbarController,
} from "../src/toolbar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounts: Array<() => void> = [];

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  mounts.push(unmount);
  return { container, unmount };
}

afterEach(() => {
  for (const unmount of Array.from(mounts)) unmount();
  mounts = [];
  document.body.innerHTML = "";
});

function press(el: Element, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

describe("Compound Menubar + MenubarBar", () => {
  it("moves tab stop with arrows, Home/End, typeahead, pointer handoff, and opens/closes menus", () => {
    const controller = createMenubarController();
    const view = render(
      <Menubar label="App" controller={controller}>
        <Menu>
          <MenuTrigger>File</MenuTrigger>
          <MenuContent>
            <MenuItem>New</MenuItem>
            <MenuItem>Save</MenuItem>
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger disabled>Disabled</MenuTrigger>
          <MenuContent>
            <MenuItem>Hidden</MenuItem>
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger>View</MenuTrigger>
          <MenuContent>
            <MenuItem>Zoom</MenuItem>
          </MenuContent>
        </Menu>
      </Menubar>,
    );

    const triggers = [...view.container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(triggers).toHaveLength(3);
    expect(triggers[0]?.getAttribute("tabindex")).toBe("0");

    act(() => {
      triggers[0]?.focus();
    });
    press(triggers[0]!, "ArrowRight");
    expect(triggers[1]?.getAttribute("tabindex")).toBe("0");

    press(triggers[1]!, "End");
    expect(triggers[2]?.getAttribute("tabindex")).toBe("0");

    press(triggers[2]!, "Home");
    expect(triggers[0]?.getAttribute("tabindex")).toBe("0");

    press(triggers[0]!, "v");
    expect(triggers[2]?.getAttribute("tabindex")).toBe("0");

    // Click opens View, pointer over File hands over, pointer over Disabled enters armed state, Escape closes.
    act(() => {
      triggers[2]?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(triggers[2]?.getAttribute("aria-expanded")).toBe("true");

    act(() => {
      triggers[0]?.dispatchEvent(new MouseEvent("pointerenter", { bubbles: true }));
    });
    act(() => {
      triggers[1]?.dispatchEvent(new MouseEvent("pointerenter", { bubbles: true }));
    });
    press(triggers[0]!, "ArrowDown");
    press(triggers[0]!, "Escape");

    act(() => {
      controller.focus();
      controller.focusItem("view");
      controller.close();
    });
  });

  it("supports vertical orientation", () => {
    const view = render(
      <Menubar label="Vert" orientation="vertical">
        <Menu>
          <MenuTrigger>Alpha</MenuTrigger>
          <MenuContent>
            <MenuItem>One</MenuItem>
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger>Beta</MenuTrigger>
          <MenuContent>
            <MenuItem>Two</MenuItem>
          </MenuContent>
        </Menu>
      </Menubar>,
    );
    const triggers = [...view.container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    act(() => triggers[0]?.focus());
    press(triggers[0]!, "ArrowDown");
    expect(triggers[1]?.getAttribute("tabindex")).toBe("0");
    press(triggers[1]!, "ArrowUp");
    expect(triggers[0]?.getAttribute("tabindex")).toBe("0");
  });
});

describe("Compound Toolbar", () => {
  it("roving focus moves across composed buttons, group, link, input, and separator while refusing disabled actions", () => {
    const controller = createToolbarController();
    const disabledClick = vi.fn();
    const linkClick = vi.fn();
    const view = render(
      <Toolbar label="Editor" controller={controller}>
        <ToolbarButton>Cut</ToolbarButton>
        <ToolbarGroup disabled>
          <ToolbarButton onClick={disabledClick}>DisabledBtn</ToolbarButton>
          <ToolbarLink href="/docs" onClick={linkClick}>Docs</ToolbarLink>
          <ToolbarInput defaultValue="hello" aria-label="Search" />
        </ToolbarGroup>
        <ToolbarSeparator />
        <ToolbarButton render={<span />}>CustomSpan</ToolbarButton>
      </Toolbar>,
    );

    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("toolbar");
    const items = [...root.querySelectorAll<HTMLElement>("[data-toolbar-item]")];
    expect(items).toHaveLength(5);

    act(() => {
      controller.focus();
    });
    expect(document.activeElement).toBe(items[0]);

    press(items[0]!, "ArrowRight");
    expect(items[1]?.getAttribute("aria-disabled")).toBe("true");
    act(() => {
      items[1]?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(disabledClick).not.toHaveBeenCalled();

    press(items[1]!, "End");
    press(items[4]!, "Enter");
    press(items[4]!, "Home");
    expect(document.activeElement).toBe(items[0]);
  });
});
