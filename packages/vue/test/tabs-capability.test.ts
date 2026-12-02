// What the Vue tabs offer beyond the primitive's options: the exposed api and
// the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import type { PrimitiveTabsApi, PrimitiveTabsItem } from "@bevelo/core";
import { Tabs } from "../src/tabs";
import {
  TabsIndicatorPart,
  TabsListPart,
  TabsPanelPart,
  TabsRootPart,
  TabsTabPart,
} from "../src/tabs-parts";

const items: PrimitiveTabsItem[] = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue tabs capabilities", () => {
  it("capability(tabs.controller) selects a tab through the exposed api and reports it", async () => {
    const reports: string[] = [];
    const wrapper = mount(Tabs, { props: { items, onChange: (next: string) => reports.push(next) } });
    const api = (wrapper.vm as unknown as { api: PrimitiveTabsApi }).api;
    api.select("two");
    await nextTick();
    const selected = (wrapper.element as HTMLElement).querySelector('[role="tab"][aria-selected="true"]');
    expect(selected?.textContent).toBe("Two");
    expect(api.selectedValue()).toBe("two");
    expect(reports).toEqual(["two"]);
    wrapper.unmount();
  });

  it("capability(tabs.parts) composes a host-placed tablist, tabs, indicator and panels", async () => {
    const Host = defineComponent({
      setup: () => () =>
        h(TabsRootPart, { items, indicator: true, label: "Sections" }, () => [
          h(TabsListPart, null, () => [
            h(TabsTabPart, { index: 0 }, () => [h("strong", null, "First")]),
            h(TabsTabPart, { index: 1 }, () => "Second"),
            h(TabsIndicatorPart),
          ]),
          h(TabsPanelPart, { index: 0 }, () => "Panel one"),
          h(TabsPanelPart, { index: 1 }, () => "Panel two"),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const root = wrapper.element as HTMLElement;
    expect(root.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Sections");
    expect(root.querySelector('[data-part="indicator"]')).not.toBeNull();
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs[0]!.querySelector("strong")?.textContent).toBe("First");
    tabs[1]!.click();
    await nextTick();
    expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    const panel = root.querySelector<HTMLElement>(`#${tabs[1]!.getAttribute("aria-controls")}`);
    expect(panel?.textContent).toBe("Panel two");
    expect(panel?.hidden).toBe(false);
    wrapper.unmount();
  });
});
