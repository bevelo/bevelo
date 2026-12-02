// VirtualList on Vue against what the React wrapper offers: host-rendered rows
// and the imperative api.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { h, nextTick } from "vue";
import { VirtualList } from "../src/virtual-list";
import type { VirtualListApi } from "../src/virtual-list";

afterEach(() => {
  document.body.innerHTML = "";
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

describe("VirtualList on Vue", () => {
  it("capability(virtual-list.renderRow) renders each row's content from its data index", async () => {
    const wrapper = mount(VirtualList, {
      attachTo: document.body,
      props: {
        count: 100,
        itemSize: 20,
        height: 200,
        label: "Invoices",
        renderRow: (index: number) => h("strong", { class: "invoice" }, "INV-" + String(index)),
      },
    });
    await nextTick();
    const list = wrapper.element as HTMLElement;
    expect(list.getAttribute("role")).toBe("list");
    const rows = [...list.querySelectorAll<HTMLElement>('[role="listitem"]')];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.querySelector("strong.invoice")?.textContent).toBe("INV-0");
    expect(rows[3]?.textContent).toBe("INV-3");
    wrapper.unmount();
  });

  it("capability(virtual-list.controller) scrolls to an index and reads the window through the exposed api", async () => {
    const wrapper = mount(VirtualList, {
      attachTo: document.body,
      props: { count: 100, itemSize: 20, height: 200, label: "Rows" },
    });
    await nextTick();
    await frame();
    const list = wrapper.element as HTMLElement;
    stub(list, "clientHeight", 200);
    stub(list, "scrollTop", 0);

    const api = (wrapper.vm as unknown as { api: VirtualListApi }).api;
    api.scrollToIndex(10);
    await frame();
    expect(list.scrollTop).toBe(200);
    expect(api.visibleRange()).toEqual({ start: 7, end: 23 });

    api.scrollToIndex(50, "center");
    await frame();
    expect(list.scrollTop).toBe(50 * 20 - 100 + 10);
    wrapper.unmount();
  });
});
