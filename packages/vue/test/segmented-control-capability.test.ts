// What the Vue segmented control offers beyond the primitive's options: the
// exposed api, the measured indicator and the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import type { PrimitiveSegmentedControlItem } from "@bevelo/core";
import { SegmentedControl, SegmentedControlIndicator } from "../src/segmented-control";
import type { SegmentedControlApi } from "../src/segmented-control";
import { SegmentedControlControlItemPart, SegmentedControlRootPart } from "../src/segmented-control-parts";

const items: PrimitiveSegmentedControlItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

/** jsdom lays nothing out: give each segment the box a browser would. */
function layOut(root: HTMLElement): void {
  [...root.querySelectorAll<HTMLElement>('[data-part="control-item"]')].forEach((segment, index) => {
    Object.defineProperty(segment, "offsetLeft", { configurable: true, value: index * 50 });
    Object.defineProperty(segment, "offsetWidth", { configurable: true, value: 48 });
  });
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue segmented control capabilities", () => {
  it("capability(segmented-control.controller) selects through the exposed api, setValue included", async () => {
    const reports: string[] = [];
    const wrapper = mount(SegmentedControl, {
      props: { items, label: "View", onChange: (next: string) => reports.push(next) },
    });
    const api = (wrapper.vm as unknown as { api: SegmentedControlApi }).api;
    api.setValue("grid");
    await nextTick();
    expect(api.value()).toBe("grid");
    api.select("list");
    await nextTick();
    const checked = (wrapper.element as HTMLElement).querySelector('[aria-checked="true"]');
    expect(checked?.textContent).toBe("List");
    expect(reports).toEqual(["grid", "list"]);
    wrapper.unmount();
  });

  it("capability(segmented-control.indicator) measures the checked segment and the direction it moved", async () => {
    const wrapper = mount(SegmentedControl, {
      props: { items, label: "View", defaultValue: "list", indicator: true },
      attachTo: document.body,
    });
    const root = wrapper.element as HTMLElement;
    layOut(root);
    const indicator = root.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    root.querySelectorAll<HTMLElement>('[data-part="control-item"]')[1]!.click();
    await nextTick();
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-width")).toBe("48px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("right");
    wrapper.unmount();
  });

  it("capability(segmented-control.parts) composes host-placed segments and an indicator", async () => {
    const reports: string[] = [];
    const Host = defineComponent({
      setup: () => () =>
        h(SegmentedControlRootPart, { items, label: "View", onChange: (next: string) => reports.push(next) }, () => [
          h(SegmentedControlControlItemPart, { index: 0 }, () => [h("i", null, "L")]),
          h(SegmentedControlControlItemPart, { index: 1 }, () => [h("i", null, "G")]),
          h(SegmentedControlIndicator),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const root = wrapper.element as HTMLElement;
    const segments = [...root.querySelectorAll<HTMLElement>('[data-part="control-item"]')];
    segments[1]!.click();
    await nextTick();
    expect(segments[1]!.getAttribute("aria-checked")).toBe("true");
    expect(reports).toEqual(["grid"]);
    expect(root.querySelector('[data-part="indicator"]')).not.toBeNull();
    wrapper.unmount();
  });
});
