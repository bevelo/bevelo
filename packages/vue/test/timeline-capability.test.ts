// What the Vue timeline offers beyond the primitive's options: feed marking,
// the exposed focus api and the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h } from "vue";
import type { TimelineItem } from "@bevelo/core";
import { Timeline } from "../src/timeline";
import type { TimelineController } from "../src/timeline";
import { TimelineItemPart, TimelineRootPart, TimelineTitlePart } from "../src/timeline-parts";

const items: TimelineItem[] = [
  { id: "ordered", title: "Ordered", status: "complete" },
  { id: "shipped", title: "Shipped", status: "active" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue timeline capabilities", () => {
  it("capability(timeline.feed) marks the list as a feed and reports busy updates", async () => {
    const wrapper = mount(Timeline, { props: { items, feed: true, busy: true } });
    const root = wrapper.element as HTMLElement;
    expect(root.getAttribute("role")).toBe("feed");
    expect(root.getAttribute("aria-busy")).toBe("true");
    await wrapper.setProps({ busy: false });
    expect(root.getAttribute("aria-busy")).toBe("false");
    wrapper.unmount();
  });

  it("capability(timeline.controller) focuses an event by position or id through the exposed api", () => {
    const wrapper = mount(Timeline, { props: { items }, attachTo: document.body });
    const api = (wrapper.vm as unknown as { api: TimelineController }).api;
    const rows = (wrapper.element as HTMLElement).querySelectorAll('[data-slot="timeline-item"]');
    api.focus(1);
    expect(document.activeElement).toBe(rows[1]);
    api.focus("ordered");
    expect(document.activeElement).toBe(rows[0]);
    wrapper.unmount();
  });

  it("capability(timeline.parts) composes host-placed events that keep the status contract", () => {
    const Host = defineComponent({
      setup: () => () =>
        h(TimelineRootPart, { items }, () => [
          h(TimelineItemPart, { index: 1 }, () => [h(TimelineTitlePart, { index: 1 }, () => [h("strong", null, "Out")])]),
        ]),
    });
    const wrapper = mount(Host);
    const row = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-slot="timeline-item"]')!;
    expect(row.getAttribute("data-status")).toBe("active");
    expect(row.querySelector('[data-part="title"] strong')?.textContent).toBe("Out");
    wrapper.unmount();
  });
});
