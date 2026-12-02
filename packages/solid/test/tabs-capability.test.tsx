// What the Solid tabs offer beyond the primitive's options: the controller on
// both surfaces and the composed parts, the indicator included.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitiveTabsItem } from "@bevelo/core";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab, createTabsController } from "../src/tabs";

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
];

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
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

describe("solid tabs capabilities", () => {
  it("capability(tabs.controller) selects a tab through the controller and reports it", () => {
    const reports: string[] = [];
    const controller = createTabsController();
    const host = view(() => <Tabs items={items} controller={controller} onChange={(next) => reports.push(next)} />);
    controller.select("two");
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Two");
    expect(controller.selectedValue()).toBe("two");
    expect(reports).toEqual(["two"]);
  });

  it("capability(tabs.parts) composes a host-placed tablist, tabs, indicator and panels", () => {
    const controller = createTabsController();
    const host = view(() => (
      <TabsRoot items={items} label="Sections" controller={controller}>
        <TabsList>
          <TabsTab value="one">
            <strong>First</strong>
          </TabsTab>
          <TabsTab value="two">Second</TabsTab>
          <TabsIndicator />
        </TabsList>
        <TabsPanel value="one">Panel one</TabsPanel>
        <TabsPanel value="two">Panel two</TabsPanel>
      </TabsRoot>
    ));
    expect(host.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Sections");
    expect(host.querySelector('[data-part="indicator"]')).not.toBeNull();
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs[0]!.querySelector("strong")?.textContent).toBe("First");
    tabs[1]!.click();
    expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    expect(controller.selectedValue()).toBe("two");
    const panel = host.querySelector<HTMLElement>(`#${tabs[1]!.getAttribute("aria-controls")}`);
    expect(panel?.textContent).toBe("Panel two");
    expect(panel?.hidden).toBe(false);
  });
});
