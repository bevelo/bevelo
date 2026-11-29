// The popover's overlay contract on the Vue headless path: the panel portals
// into the layer root, positions against its anchor, and dismissal reaches the
// host.

import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h } from "vue";
import { Popover } from "../src/popover";

describe("Popover", () => {
  it("portals the panel and positions it against the anchor", async () => {
    const onOpenChange = vi.fn();
    const trigger = document.createElement("button");
    document.body.append(trigger);
    const host = defineComponent({
      render() {
        return h(Popover as never, {
          open: true,
          label: "Details",
          anchor: () => trigger,
          onOpenChange,
        }, { default: () => "panel words" });
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const anyPanel = [...document.body.querySelectorAll("div")].find((node) => node.textContent?.includes("panel words") && (node as HTMLElement).style.position === "absolute");
    expect(anyPanel).not.toBeUndefined();
    expect(wrapper.element.contains(anyPanel as Node)).toBe(false);
    trigger.remove();
    wrapper.unmount();
  });

  it("reports Escape as a close the host can answer", async () => {
    const onOpenChange = vi.fn();
    const trigger = document.createElement("button");
    document.body.append(trigger);
    const host = defineComponent({
      render() {
        return h(Popover as never, {
          open: true,
          label: "Details",
          anchor: () => trigger,
          onOpenChange,
        });
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await wrapper.vm.$nextTick();
    expect(onOpenChange).toHaveBeenCalled();
    trigger.remove();
    wrapper.unmount();
  });
});
