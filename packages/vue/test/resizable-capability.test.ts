// What the Vue resizable group offers beyond the primitive's options: the
// layout controller, the layout events and the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import type { ResizableController } from "@bevelo/core";
import { Resizable } from "../src/resizable";
import { ResizableHandlePart, ResizablePanelPart, ResizableRootPart } from "../src/resizable-parts";

const panels = [
  { id: "nav", defaultSize: 30 },
  { id: "main", defaultSize: 70 },
];

const press = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
};

/** The key coming up, which completes the change it made. */
const release = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue resizable capabilities", () => {
  it("capability(resizable.controller) resizes by id, collapses and expands through the exposed api", async () => {
    const wrapper = mount(Resizable, { props: { panels, label: "Layout" } });
    const api = (wrapper.vm as unknown as { api: ResizableController }).api;
    expect(api.getLayout()).toEqual([30, 70]);
    api.resize("nav", 40);
    expect(api.sizes()).toEqual([40, 60]);
    api.collapse("nav");
    expect(api.isCollapsed("nav")).toBe(true);
    api.expand("nav");
    await nextTick();
    expect(api.sizes()).toEqual([30, 70]);
    const separator = (wrapper.element as HTMLElement).querySelector('[role="separator"]');
    expect(separator?.getAttribute("aria-valuenow")).toBe("30");
    wrapper.unmount();
  });

  it("capability(resizable.layout) reports a committed layout as layoutChange and layoutCommit with a reason", async () => {
    const changes: unknown[][] = [];
    const commits: unknown[][] = [];
    const resizes: number[][] = [];
    const wrapper = mount(Resizable, {
      props: {
        panels,
        label: "Layout",
        onLayoutChange: (...args: unknown[]) => changes.push(args),
        onLayoutCommit: (...args: unknown[]) => commits.push(args),
        onResize: (sizes: number[]) => resizes.push(sizes),
      },
      attachTo: document.body,
    });
    const separator = (wrapper.element as HTMLElement).querySelector('[role="separator"]')!;
    press(separator, "ArrowRight");
    release(separator, "ArrowRight");
    await nextTick();
    expect(resizes).toHaveLength(1);
    const layout = resizes[0]!;
    expect(layout[0]).toBeGreaterThan(30);
    expect(changes).toEqual([[layout, expect.objectContaining({ reason: "step-key" })]]);
    expect(commits).toEqual([[layout, expect.objectContaining({ reason: "step-key" })]]);
    wrapper.unmount();
  });

  it("capability(resizable.parts) composes host-placed panels and a handle that keep the separator contract", async () => {
    const reports: number[][] = [];
    const Host = defineComponent({
      setup: () => () =>
        h(ResizableRootPart, { panels, label: "Layout", onResize: (sizes: number[]) => reports.push(sizes) }, () => [
          h(ResizablePanelPart, { index: 0 }, () => "Navigation"),
          h(ResizableHandlePart, { index: 0 }, () => [h("span", { class: "grip" })]),
          h(ResizablePanelPart, { index: 1 }, () => "Main"),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const separator = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[role="separator"]')!;
    expect(separator.querySelector(".grip")).not.toBeNull();
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
    press(separator, "ArrowRight");
    await nextTick();
    expect(reports).toHaveLength(1);
    expect(separator.getAttribute("aria-valuenow")).toBe(String(reports[0]![0]));
    wrapper.unmount();
  });
});
