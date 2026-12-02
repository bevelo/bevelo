// What the Vue accordion offers beyond the primitive's options: the exposed
// api and the composition parts.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import type { AccordionItem } from "@bevelo/core";
import { Accordion } from "../src/accordion";
import type { AccordionApi } from "../src/accordion";
import {
  AccordionItemPart,
  AccordionPanelPart,
  AccordionRootPart,
  AccordionTriggerPart,
} from "../src/accordion-parts";

const items: AccordionItem[] = [
  { value: "a", label: "A", content: ["Body A"] },
  { value: "b", label: "B" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue accordion capabilities", () => {
  it("capability(accordion.controller) opens, closes and opens every item through the exposed api", async () => {
    const reports: string[][] = [];
    const wrapper = mount(Accordion, {
      props: { items, type: "multiple", onChange: (next: string[]) => reports.push(next) },
    });
    const api = (wrapper.vm as unknown as { api: AccordionApi }).api;
    const root = wrapper.element as HTMLElement;
    const expanded = () =>
      [...root.querySelectorAll('[data-part="trigger"]')].map((el) => el.getAttribute("aria-expanded"));
    api.open("a");
    await nextTick();
    expect(expanded()).toEqual(["true", "false"]);
    api.openAll();
    await nextTick();
    expect(expanded()).toEqual(["true", "true"]);
    api.close("a");
    await nextTick();
    api.closeAll();
    await nextTick();
    expect(expanded()).toEqual(["false", "false"]);
    expect(reports).toEqual([["a"], ["a", "b"], ["b"], []]);
    wrapper.unmount();
  });

  it("capability(accordion.parts) composes host-placed rows that keep the disclosure contract", async () => {
    const Host = defineComponent({
      setup: () => () =>
        h(AccordionRootPart, { items }, () => [
          h(AccordionItemPart, { index: 0 }, () => [
            h("h4", null, [h(AccordionTriggerPart, { index: 0 }, () => [h("em", null, "Rich A")])]),
            h(AccordionPanelPart, { index: 0 }, () => "Composed body"),
          ]),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const root = wrapper.element as HTMLElement;
    const trigger = root.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.querySelector("em")?.textContent).toBe("Rich A");
    trigger.click();
    await nextTick();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = root.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Composed body");
    expect(panel.getAttribute("aria-labelledby")).toBe(trigger.id);
    wrapper.unmount();
  });
});
