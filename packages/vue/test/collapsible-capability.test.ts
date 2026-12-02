// What the Vue collapsible offers beyond the primitive's options: the exposed
// api and the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { Collapsible } from "../src/collapsible";
import type { CollapsibleApi } from "../src/collapsible";
import { CollapsiblePanelPart, CollapsibleRootPart, CollapsibleTriggerPart } from "../src/collapsible-parts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue collapsible capabilities", () => {
  it("capability(collapsible.controller) opens, closes and toggles through the exposed api", async () => {
    const wrapper = mount(Collapsible, { props: { label: "Details" }, slots: { default: () => "Body" } });
    const api = (wrapper.vm as unknown as { api: CollapsibleApi }).api;
    const trigger = () => (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    api.open();
    await nextTick();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect((wrapper.element as HTMLElement).querySelector('[data-part="panel"]')?.textContent).toBe("Body");
    api.toggle();
    await nextTick();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    api.setOpen(true);
    await nextTick();
    api.close();
    await nextTick();
    expect((wrapper.element as HTMLElement).querySelector('[data-part="panel"]')).toBeNull();
    wrapper.unmount();
  });

  it("capability(collapsible.parts) composes a host-placed trigger and panel that keep the disclosure contract", async () => {
    const opened: boolean[] = [];
    const Host = defineComponent({
      setup: () => () =>
        h(CollapsibleRootPart, { onOpenChange: (next: boolean) => opened.push(next) }, () => [
          h(CollapsibleTriggerPart, { class: "mine" }, () => "Toggle"),
          h(CollapsiblePanelPart, null, () => "Content"),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const trigger = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.className).toBe("mine");
    trigger.click();
    await nextTick();
    expect(opened).toEqual([true]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Content");
    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
    wrapper.unmount();
  });
});
