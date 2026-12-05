// Collection parts inside the host's own components: the root learns them from
// their registrations, so keyboard movement, selection and controllers reach
// them, and the server markup still carries the parts the root can see.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Listbox, ListboxItem } from "../src/listbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../src/select";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "../src/accordion";
import { Tabs, TabsList, TabsPanel, TabsTab, createTabsController } from "../src/tabs";
import { Tree, TreeGroup, TreeItem, TreeItemLabel } from "../src/tree";
import { ToggleGroup } from "../src/toggle-group";
import { Toggle } from "../src/toggle";
import { SegmentedControl, SegmentedControlItem } from "../src/segmented-control";
import { RadioGroup, Radio } from "../src/radio";
import { Rating, RatingItem } from "../src/rating";
import { Resizable, ResizableHandle, ResizablePanel } from "../src/resizable";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../src/menu";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "../src/navigation-menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactNode): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return container;
}

function press(target: Element, key: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

function click(target: Element | null | undefined): void {
  act(() => {
    target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

/**
 * A host component that renders parts the root cannot see: they come from a
 * function prop, not from `children`, so no walk of the element tree reaches them.
 */
function Wrap({ parts }: { readonly parts: () => ReactNode }) {
  return <>{parts()}</>;
}

describe("collection parts inside host components", () => {
  it("Listbox: arrow keys move through wrapped options in document order", () => {
    const onChange = vi.fn();
    const host = render(
      <Listbox label="Fruit" onChange={onChange}>
        <ListboxItem value="apple">Apple</ListboxItem>
        <Wrap
          parts={() => (
            <>
          <ListboxItem value="pear">Pear</ListboxItem>
          <ListboxItem value="plum">Plum</ListboxItem>
            </>
          )}
        />
      </Listbox>,
    );
    const list = host.querySelector('[role="listbox"]') as HTMLElement;
    const options = [...host.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    expect(options).toEqual(["Apple", "Pear", "Plum"]);
    act(() => list.focus());
    press(list, "End");
    press(list, "Enter");
    expect(onChange.mock.calls.at(-1)?.[0]).toBe("plum");
  });

  it("Select: a wrapped option shows as the value and keeps its place", () => {
    const host = render(
      <Select defaultOpen defaultValue="pear">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <Wrap
            parts={() => (
              <>
            <SelectItem value="pear">Pear</SelectItem>
              </>
            )}
          />
          <SelectItem value="plum">Plum</SelectItem>
        </SelectContent>
      </Select>,
    );
    const options = [...document.body.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    expect(options).toEqual(["Apple", "Pear", "Plum"]);
    expect(host.querySelector("button")?.textContent).toContain("Pear");
  });

  it("Accordion: arrow keys move between wrapped triggers", () => {
    function Item({ value }: { readonly value: string }) {
      return (
        <AccordionItem value={value}>
          <AccordionHeader>
            <AccordionTrigger>{value}</AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel>{value} body</AccordionPanel>
        </AccordionItem>
      );
    }
    const host = render(
      <Accordion>
        <Item value="one" />
        <Item value="two" />
      </Accordion>,
    );
    const triggers = host.querySelectorAll<HTMLButtonElement>("button");
    act(() => triggers[0]?.focus());
    press(triggers[0] as Element, "ArrowDown");
    expect(document.activeElement).toBe(triggers[1]);
  });

  it("Tabs: wrapped tabs are items; arrows and the controller select them", () => {
    const controller = createTabsController();
    const onChange = vi.fn();
    const host = render(
      <Tabs defaultValue="a" controller={controller} onChange={onChange}>
        <TabsList>
          <Wrap
            parts={() => (
              <>
            <TabsTab value="a">A</TabsTab>
            <TabsTab value="b">B</TabsTab>
              </>
            )}
          />
        </TabsList>
        <TabsPanel value="a">Panel A</TabsPanel>
        <Wrap
          parts={() => (
            <>
          <TabsPanel value="b">Panel B</TabsPanel>
            </>
          )}
        />
      </Tabs>,
    );
    const tabs = host.querySelectorAll<HTMLElement>('[role="tab"]');
    expect([...tabs].map((t) => t.textContent)).toEqual(["A", "B"]);
    act(() => tabs[0]?.focus());
    press(tabs[0] as Element, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith("b");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    act(() => controller.select("a"));
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
  });

  it("Tree: keyboard reaches rows a host component renders", () => {
    function Rows() {
      return (
        <>
          <TreeItem value="src">
            <TreeItemLabel>src</TreeItemLabel>
            <TreeGroup>
              <TreeItem value="index">
                <TreeItemLabel>index</TreeItemLabel>
              </TreeItem>
            </TreeGroup>
          </TreeItem>
          <TreeItem value="readme">
            <TreeItemLabel>readme</TreeItemLabel>
          </TreeItem>
        </>
      );
    }
    const onChange = vi.fn();
    const host = render(
      <Tree label="Files" onChange={onChange}>
        <Rows />
      </Tree>,
    );
    const tree = host.querySelector('[role="tree"]') as HTMLElement;
    const first = host.querySelector<HTMLElement>('[data-value="src"]') as HTMLElement;
    act(() => first.focus());
    press(tree, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(["src"], expect.anything());
    press(tree, "ArrowRight");
    expect(document.activeElement?.getAttribute("data-value")).toBe("index");
  });

  it("ToggleGroup: wrapped toggles press and move with arrows", () => {
    const onChange = vi.fn();
    const host = render(
      <ToggleGroup label="Format" onChange={onChange}>
        <Toggle value="bold">Bold</Toggle>
        <Wrap
          parts={() => (
            <>
          <Toggle value="italic">Italic</Toggle>
            </>
          )}
        />
      </ToggleGroup>,
    );
    const buttons = host.querySelectorAll<HTMLButtonElement>("button");
    expect([...buttons].map((b) => b.textContent)).toEqual(["Bold", "Italic"]);
    click(buttons[1]);
    expect(onChange).toHaveBeenLastCalledWith(["italic"], expect.objectContaining({ reason: expect.any(String) }));
    act(() => buttons[0]?.focus());
    press(buttons[0] as Element, "ArrowRight");
    expect(document.activeElement).toBe(buttons[1]);
  });

  it("SegmentedControl: a wrapped segment selects", () => {
    const onChange = vi.fn();
    const host = render(
      <SegmentedControl label="View" defaultValue="list" onChange={onChange}>
        <SegmentedControlItem value="list">List</SegmentedControlItem>
        <Wrap
          parts={() => (
            <>
          <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
            </>
          )}
        />
      </SegmentedControl>,
    );
    const items = host.querySelectorAll<HTMLElement>('[data-part="control-item"]');
    expect([...items].map((i) => i.textContent)).toEqual(["List", "Grid"]);
    click(items[1]);
    expect(onChange).toHaveBeenLastCalledWith("grid");
    expect(items[1]?.getAttribute("aria-checked")).toBe("true");
  });

  it("RadioGroup: arrow keys reach a wrapped radio", () => {
    const onChange = vi.fn();
    const host = render(
      <RadioGroup label="Size" defaultValue="s" onChange={onChange}>
        <Radio value="s">Small</Radio>
        <Wrap
          parts={() => (
            <>
          <Radio value="l">Large</Radio>
            </>
          )}
        />
      </RadioGroup>,
    );
    const radios = host.querySelectorAll<HTMLElement>('[role="radio"]');
    act(() => radios[0]?.focus());
    press(radios[0] as Element, "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("l", expect.objectContaining({ reason: expect.any(String) }));
  });

  it("Rating: wrapped stars without a value are numbered in order", () => {
    function Stars() {
      return (
        <>
          <RatingItem />
          <RatingItem />
          <RatingItem />
        </>
      );
    }
    const host = render(
      <Rating label="Quality" max={3} defaultValue={2}>
        <Stars />
      </Rating>,
    );
    const stars = [...host.querySelectorAll<HTMLElement>('[data-part="star"]')];
    expect(stars).toHaveLength(3);
    expect(new Set(stars.map((s) => s.getAttribute("data-index") ?? s.getAttribute("aria-label"))).size).toBe(3);
  });

  it("Resizable: wrapped panels take their sizes and the separator moves them", () => {
    function Side() {
      return <ResizablePanel id="side" defaultSize={30}>Side</ResizablePanel>;
    }
    const onResize = vi.fn();
    const host = render(
      <Resizable label="Layout" onResize={onResize}>
        <Side />
        <ResizableHandle aria-label="Resize" />
        <ResizablePanel id="main">Main</ResizablePanel>
      </Resizable>,
    );
    const sizes = [...host.querySelectorAll<HTMLElement>('[data-slot="resizable-panel"]')].map((el) =>
      Number(el.dataset["size"]),
    );
    expect(sizes).toEqual([30, 70]);
    const separator = host.querySelector('[role="separator"]') as HTMLElement;
    press(separator, "ArrowRight");
    expect(onResize).toHaveBeenCalled();
  });

  it("Menu: a wrapped item runs its action", () => {
    function Items() {
      return (
        <>
          <MenuItem value="copy">Copy</MenuItem>
          <MenuItem value="paste">Paste</MenuItem>
        </>
      );
    }
    const onAction = vi.fn();
    render(
      <Menu defaultOpen onAction={onAction}>
        <MenuTrigger>Edit</MenuTrigger>
        <MenuContent>
          <MenuItem value="cut">Cut</MenuItem>
          <Items />
        </MenuContent>
      </Menu>,
    );
    const items = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((i) => i.textContent?.trim())).toEqual(["Cut", "Copy", "Paste"]);
    click(items[2]);
    expect(onAction).toHaveBeenLastCalledWith("paste");
  });

  it("NavigationMenu: a wrapped item opens its own panel", () => {
    function Section() {
      return (
        <NavigationMenuItem value="docs">
          <NavigationMenuTrigger>Docs</NavigationMenuTrigger>
          <NavigationMenuContent>Docs panel</NavigationMenuContent>
        </NavigationMenuItem>
      );
    }
    const host = render(
      <NavigationMenu label="Main">
        <NavigationMenuList>
          <NavigationMenuItem value="home">
            <NavigationMenuTrigger>Home</NavigationMenuTrigger>
            <NavigationMenuContent>Home panel</NavigationMenuContent>
          </NavigationMenuItem>
          <Section />
        </NavigationMenuList>
      </NavigationMenu>,
    );
    const triggers = host.querySelectorAll<HTMLButtonElement>("button");
    expect([...triggers].map((t) => t.textContent)).toEqual(["Home", "Docs"]);
    click(triggers[1]);
    expect(triggers[1]?.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("Docs panel");
  });
});

describe("server markup keeps the walked parts", () => {
  it("Tree", () => {
    const html = renderToString(
      <Tree label="Files" defaultExpanded={["src"]}>
        <TreeItem value="src">
          <TreeItemLabel>src</TreeItemLabel>
          <TreeGroup>
            <TreeItem value="index">
              <TreeItemLabel>index</TreeItemLabel>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>,
    );
    expect(html).toContain('data-value="src"');
    expect(html).toContain('data-value="index"');
    expect(html.match(/role="treeitem"/gu)).toHaveLength(2);
  });

  it("Tabs", () => {
    const html = renderToString(
      <Tabs defaultValue="b">
        <TabsList>
          <TabsTab value="a">A</TabsTab>
          <TabsTab value="b">B</TabsTab>
        </TabsList>
        <TabsPanel value="a">Panel A</TabsPanel>
        <TabsPanel value="b">Panel B</TabsPanel>
      </Tabs>,
    );
    expect(html.match(/role="tab"/gu)).toHaveLength(2);
    expect(html).toContain("Panel B");
    expect(html).not.toContain("hidden=\"\"><span");
  });

  it("Select", () => {
    const html = renderToString(
      <Select defaultValue="pear">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="pear">Pear</SelectItem>
        </SelectContent>
      </Select>,
    );
    expect(html).toContain("Pear");
  });
});
