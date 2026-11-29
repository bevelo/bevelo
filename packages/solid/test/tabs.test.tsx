// The Solid tabs, on the headless primitive: the whole component's markup and
// selection, the roving tab stop and the DOM focus the adapter moves, the
// controlled value, the panels and their ids, and the composition surface
// (TabsList/TabsTab/TabsTrigger/TabsPanel).

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Tabs, TabsList, TabsPanel, TabsRoot, TabsTab, TabsTrigger } from "../src/tabs";
import type { PrimitiveTabsItem } from "@ui-kit/core/primitives/tabs";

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

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One", content: ["First"] },
  { value: "two", label: "Two", content: ["Second"] },
  { value: "three", label: "Three" },
];

const tabs = (host: ParentNode): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-part="tab"]'),
];
const tab = (host: ParentNode, value: string): HTMLButtonElement | undefined =>
  tabs(host).find((element) => element.id.endsWith("-tab-" + value));
const panels = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[data-part="panel"]'),
];
const panel = (host: ParentNode, value: string): HTMLElement | undefined =>
  panels(host).find((element) => element.id.endsWith("-panel-" + value));
const tabStops = (host: ParentNode): HTMLElement[] =>
  tabs(host).filter((element) => element.getAttribute("tabindex") === "0");
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("Tabs", () => {
  it("renders the tablist, one tab per item and every panel", () => {
    const host = renderView(() => <Tabs id="t" label="Sections" items={items} />);
    const tablist = host.querySelector<HTMLElement>("[role=tablist]");
    expect(tablist?.getAttribute("data-part")).toBe("list");
    expect(tablist?.getAttribute("data-slot")).toBe("tabs-list");
    expect(tablist?.getAttribute("aria-label")).toBe("Sections");
    expect(tablist?.hasAttribute("aria-orientation")).toBe(false);
    expect(tabs(host)).toHaveLength(3);
    expect(panels(host)).toHaveLength(3);
    expect(tab(host, "one")?.id).toBe("t-tab-one");
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("false");
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
    expect(panel(host, "one")?.getAttribute("role")).toBe("tabpanel");
    expect(panel(host, "one")?.getAttribute("aria-labelledby")).toBe("t-tab-one");
    expect(panel(host, "one")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(true);
    expect(panel(host, "one")?.textContent).toBe("First");
    expect(host.querySelector('[data-slot="tabs"]')?.getAttribute("data-orientation")).toBe(
      "horizontal",
    );
  });

  it("selects on a click and reports the value once", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <Tabs items={items} onValueChange={(value) => seen.push(value)} />
    ));
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "one")?.hasAttribute("hidden")).toBe(true);
    expect(tabStops(host)).toEqual([tab(host, "two")]);
  });

  it("refuses a disabled tab's press", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <Tabs
        items={[
          { value: "one", label: "One" },
          { value: "two", label: "Two", disabled: true },
        ]}
        onValueChange={(value) => seen.push(value)}
      />
    ));
    expect(tab(host, "two")?.getAttribute("aria-disabled")).toBe("true");
    click(tab(host, "two") as Element);
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves focus and selection with the arrow keys", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <Tabs items={items} onValueChange={(value) => seen.push(value)} />
    ));
    expect(press(tab(host, "one") as Element, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("follows the live reading direction for horizontal arrows", () => {
    const host = renderView(() => <Tabs items={items} />);
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    if (root === null) throw new Error("no tabs root");
    root.style.direction = "rtl";

    expect(press(tab(host, "one") as Element, "ArrowLeft")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");

    press(tab(host, "two") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "one"));
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves only focus in manual mode and selects on Enter", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <Tabs items={items} activationMode="manual" onValueChange={(value) => seen.push(value)} />
    ));
    press(tab(host, "one") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    press(tab(host, "two") as Element, "Enter");
    expect(seen).toEqual(["two"]);
  });

  it("follows a controlled value and reports without applying a press", () => {
    const seen: string[] = [];
    const [value, setValue] = createSignal("one");
    const host = renderView(() => (
      <Tabs
        items={items}
        value={value()}
        onValueChange={(next) => seen.push(next)}
      />
    ));
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    setValue("two");
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("omits the inactive panels and their references when mountAllPanels is off", () => {
    const host = renderView(() => <Tabs items={items} mountAllPanels={false} id="t" />);
    expect(panels(host)).toHaveLength(1);
    expect(panel(host, "one")).toBeDefined();
    expect(tab(host, "two")?.hasAttribute("aria-controls")).toBe(false);
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
  });

  it("writes the direction of the selection change onto the root, the tabs and the panels", () => {
    const host = renderView(() => <Tabs items={items} />);
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    expect(root?.getAttribute("data-activation-direction")).toBe("none");
    click(tab(host, "two") as Element);
    expect(root?.getAttribute("data-activation-direction")).toBe("right");
    expect(tab(host, "two")?.getAttribute("data-activation-direction")).toBe("right");
    expect(panel(host, "two")?.getAttribute("data-activation-direction")).toBe("right");
    click(tab(host, "one") as Element);
    expect(root?.getAttribute("data-activation-direction")).toBe("left");
  });

  it("renders the indicator only when the host opts in", () => {
    expect(
      renderView(() => <Tabs items={items} />).querySelector("[data-part=indicator]"),
    ).toBeNull();
    dispose?.();
    const host = renderView(() => <Tabs items={items} indicator />);
    const indicator = host.querySelector<HTMLElement>('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("tabs-indicator");
    expect(indicator?.getAttribute("role")).toBe("presentation");
    expect(indicator?.parentElement?.getAttribute("role")).toBe("tablist");
    // The measurement runs after mount: the list is the containing block and the
    // indicator has been placed (jsdom has no layout, so the boxes are zero).
    expect(indicator?.parentElement?.style.position).toBe("relative");
    expect(indicator?.style.width).toBe("0px");
  });

  it("puts the host's unknown props on the root and keeps the id as an id prefix", () => {
    const host = renderView(() => (
      <Tabs items={items} id="t" class="host" data-testid="tabs" />
    ));
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    expect(root?.className).toBe("host");
    expect(root?.getAttribute("data-testid")).toBe("tabs");
    expect(root?.hasAttribute("id")).toBe(false);
  });

  it("renders description content and an item icon", () => {
    const host = renderView(() => (
      <Tabs
        items={[
          {
            value: "one",
            label: "One",
            icon: [{ tag: "svg", attrs: { "data-icon": "star" } }],
            content: [{ tag: "p", children: ["Body"] }],
          },
        ]}
      />
    ));
    const icon = host.querySelector<HTMLElement>('[data-part="icon"]');
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[data-icon='star']")).not.toBeNull();
    expect(panel(host, "one")?.querySelector("p")?.textContent).toBe("Body");
  });
});

describe("Tabs composition", () => {
  it("renders the tree from the item list the root supplies", () => {
    const host = renderView(() => (
      <TabsRoot defaultValue="two" items={items}>
        <TabsList aria-label="Settings">
          <TabsTab value="one">One</TabsTab>
          <TabsTab value="two">Two</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </TabsRoot>
    ));
    const tablist = host.querySelector<HTMLElement>("[role=tablist]");
    expect(tablist?.getAttribute("data-part")).toBe("list");
    expect(tablist?.getAttribute("aria-label")).toBe("Settings");
    expect(tabs(host).map((element) => element.textContent)).toEqual(["One", "Two"]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("false");
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "one")?.textContent).toBe("First");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("selects on a click and reports through the root's handler", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <TabsRoot defaultValue="one" items={items} onValueChange={(value) => seen.push(value)}>
        <TabsList>
          <TabsTab value="one">One</TabsTab>
          <TabsTrigger value="two">Two</TabsTrigger>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </TabsRoot>
    ));
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("moves focus between the parts with the arrow keys", () => {
    const host = renderView(() => (
      <Tabs defaultValue="one" items={items}>
        <TabsList>
          <TabsTab value="one">One</TabsTab>
          <TabsTab value="two">Two</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </Tabs>
    ));
    press(tab(host, "one") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
  });

  it("still calls the host's own key handler after the kit's", () => {
    const seen: string[] = [];
    const host = renderView(() => (
      <Tabs defaultValue="one" items={items}>
        <TabsList>
          <TabsTab value="one" onKeyDown={() => seen.push("host")}>
            One
          </TabsTab>
          <TabsTab value="two">Two</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </Tabs>
    ));
    press(tab(host, "one") as Element, "ArrowRight");
    expect(seen).toEqual(["host"]);
    expect(document.activeElement).toBe(tab(host, "two"));
  });

  it("says how to wire a part used outside its tabs", () => {
    expect(() =>
      renderView(() => (
        <TabsList>
          <span>x</span>
        </TabsList>
      )),
    ).toThrow(/must be rendered inside <Tabs>/u);
  });

  it("says which value a part names that no item has", () => {
    expect(() =>
      renderView(() => (
        <Tabs defaultValue="one" items={items}>
          <TabsList>
            <TabsTab value="one">One</TabsTab>
          </TabsList>
          <TabsPanel value="missing">x</TabsPanel>
        </Tabs>
      )),
    ).toThrow(/no item has that value/u);
  });

  it("refuses a composed panel the primitive is not mounting", () => {
    expect(() =>
      renderView(() => (
        <Tabs defaultValue="one" items={items} mountAllPanels={false}>
          <TabsList>
            <TabsTab value="one">One</TabsTab>
            <TabsTab value="two">Two</TabsTab>
          </TabsList>
          <TabsPanel value="one">First</TabsPanel>
          <TabsPanel value="two">Second</TabsPanel>
        </Tabs>
      )),
    ).toThrow(/the panel is not mounted/u);
  });

  it("passes props on a part through to its element", () => {
    const host = renderView(() => (
      <Tabs defaultValue="one" items={items}>
        <TabsList class="row" data-testid="list">
          <TabsTab value="one" class="first">
            One
          </TabsTab>
        </TabsList>
        <TabsPanel value="one" class="body">
          First
        </TabsPanel>
      </Tabs>
    ));
    expect(host.querySelector("[role=tablist]")?.className).toBe("row");
    expect(tab(host, "one")?.className).toContain("first");
    expect(panel(host, "one")?.className).toContain("body");
  });

  it("falls back to the item's label and content when a part is empty", () => {
    const host = renderView(() => (
      <Tabs
        defaultValue="one"
        items={[
          { value: "one", label: "One", content: [{ tag: "p", children: ["Body"] }] },
        ]}
      >
        <TabsList>
          <TabsTab value="one" />
        </TabsList>
        <TabsPanel value="one" />
      </Tabs>
    ));
    expect(tab(host, "one")?.textContent).toBe("One");
    expect(panel(host, "one")?.querySelector("p")?.textContent).toBe("Body");
  });
});
