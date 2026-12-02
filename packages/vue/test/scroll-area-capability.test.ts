// What the Vue scroll area offers beyond the primitive's options: the
// visibility type hook and the exposed api with the edge answers.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { ScrollArea } from "../src/scroll-area";
import type { ScrollAreaApi } from "../src/scroll-area";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue scroll area capabilities", () => {
  it("capability(scroll-area.type) publishes the visibility type on the region", () => {
    const wrapper = mount(ScrollArea, { props: { type: "hover", dir: "rtl" }, slots: { default: () => "Content" } });
    const root = wrapper.element as HTMLElement;
    expect(root.getAttribute("data-type")).toBe("hover");
    expect(root.getAttribute("dir")).toBe("rtl");
    wrapper.unmount();
  });

  it("capability(scroll-area.controller) answers the edges and scrolls home through the exposed api", () => {
    const wrapper = mount(ScrollArea, { slots: { default: () => "Content" }, attachTo: document.body });
    const api = (wrapper.vm as unknown as { api: ScrollAreaApi }).api;
    const viewport = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    expect(api.isAtStart()).toBe(true);
    expect(api.isAtEnd()).toBe(true);
    viewport.scrollTop = 40;
    api.scrollToStart();
    expect(viewport.scrollTop).toBe(0);
    expect(typeof api.scrollToEnd).toBe("function");
    wrapper.unmount();
  });
});
