// The strict virtual list on Vue: Vue owns rendering and the element; the primitive sees
// only measurement facts and answers with the window.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { StrictVirtualList } from "../src/virtual-list-strict";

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

function rowsIn(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-index]")];
}

describe("StrictVirtualList on Vue", () => {
  it("renders the primitive window through Vue-owned rows and rewinds on scroll facts", async () => {
    const Host = defineComponent({
      setup: () => () => h(StrictVirtualList, { count: 100, itemSize: 20, height: 200, label: "Rows" }, {
        row: ({ index }: { index: number }) => [`R${index}`],
      }),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await nextTick();
    const scroller = wrapper.element as HTMLElement;
    expect(scroller.getAttribute("role")).toBe("list");
    expect(scroller.getAttribute("aria-label")).toBe("Rows");
    expect(rowsIn(scroller).map((row) => row.textContent)).toEqual([
      "R0", "R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12",
    ]);
    expect(scroller.querySelector("[data-part=spacer]")).not.toBeNull();

    stub(scroller, "clientHeight", 200);
    stub(scroller, "scrollTop", 400);
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    await nextTick();
    await nextTick();
    const indexes = rowsIn(scroller).map((row) => Number(row.getAttribute("data-index")));
    expect(indexes[0]).toBeGreaterThan(10);
    expect(indexes).toContain(20);
    expect(scroller.getAttribute("data-visible")).not.toBe("0-13");
    wrapper.unmount();
  });

  it("updates when Vue props change", async () => {
    const Host = defineComponent({
      data: () => ({ count: 20 }),
      render() {
        return h(StrictVirtualList, { count: this.count, itemSize: 20, height: 100 });
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await nextTick();
    const scroller = wrapper.element as HTMLElement;
    expect(scroller.querySelector("[data-part=spacer]")?.getAttribute("style")).toContain("400px");
    (wrapper.vm as unknown as { count: number }).count = 50;
    await nextTick();
    await nextTick();
    expect(scroller.querySelector("[data-part=spacer]")?.getAttribute("style")).toContain("1000px");
    wrapper.unmount();
  });
});
