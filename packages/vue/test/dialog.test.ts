// The dialog family's overlay contract on the Vue headless path: the panel
// portals into the layer root, dismissal reaches the host, and the layer
// releases when the dialog closes.

import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, ref } from "vue";
import { Dialog } from "../src/dialog";

function host() {
  return defineComponent({
    setup() {
      const open = ref(true);
      const onOpenChange = vi.fn();
      return { open, onOpenChange };
    },
    render() {
      return h(Dialog as never, {
        open: this.open,
        label: "Settings",
        description: "A description.",
        onOpenChange: this.onOpenChange,
      });
    },
  });
}

describe("Dialog", () => {
  it("portals the panel into the layer root while open", async () => {
    const wrapper = mount(host(), { attachTo: document.body });
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const panel = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(panel).not.toBeNull();
    // The panel is not inside the mounted host's tree: the portal moved it.
    expect(wrapper.element.contains(panel)).toBe(false);
    expect(panel?.getAttribute("aria-label") ?? panel?.getAttribute("aria-labelledby")).not.toBeNull();
    wrapper.unmount();
  });

  it("reports Escape as a dismissal the host can answer", async () => {
    const wrapper = mount(host(), { attachTo: document.body });
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const panel = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(panel).not.toBeNull();
    // The dismissal binding listens on document.body, the way the platform
    // wires it; the event must be cancelable for the prevented-default contract.
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await wrapper.vm.$nextTick();
    expect((wrapper.vm as unknown as { onOpenChange: ReturnType<typeof vi.fn> }).onOpenChange).toHaveBeenCalled();
    wrapper.unmount();
  });

  it("a modal dialog paints a backdrop sibling before the panel", async () => {
    const wrapper = mount(host(), { attachTo: document.body });
    await wrapper.vm.$nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const panel = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    const backdrop = document.body.querySelector('[data-part="backdrop"], [data-slot="dialog-backdrop"]') as HTMLElement | null;
    expect(backdrop).not.toBeNull();
    if (panel !== null && backdrop !== null) {
      const position = backdrop.compareDocumentPosition(panel);
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    }
    wrapper.unmount();
  });
});
