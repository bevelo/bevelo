// What the Vue toggle offers beyond the primitive's options: icon content in
// the icon part, and toggles composed into a group by value.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { Toggle } from "../src/toggle";
import { ToggleGroupRootPart, ToggleGroupTogglePart } from "../src/toggle-group-parts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue toggle capabilities", () => {
  it("capability(toggle.icon) renders icon content in the icon part, decorative beside a label", () => {
    const wrapper = mount(Toggle, { props: { label: "Bold", icon: h("svg", { class: "glyph" }) } });
    const icon = (wrapper.element as HTMLElement).querySelector<HTMLElement>('[data-part="icon"]')!;
    expect(icon.querySelector("svg.glyph")).not.toBeNull();
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect((wrapper.element as HTMLElement).textContent).toBe("Bold");
    wrapper.unmount();
  });

  it("capability(toggle.group) composes host-placed toggles into a group by value", async () => {
    const reports: string[][] = [];
    const items = [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic" },
    ];
    const Host = defineComponent({
      setup: () => () =>
        h(ToggleGroupRootPart, { items, type: "multiple", label: "Format", onChange: (next: string[]) => reports.push(next) }, () => [
          h(ToggleGroupTogglePart, { index: 0 }, () => [h("b", null, "B")]),
          h(ToggleGroupTogglePart, { index: 1 }, () => [h("i", null, "I")]),
        ]),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const toggles = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>('[data-part="toggle"]')];
    toggles[1]!.click();
    await nextTick();
    expect(toggles[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(reports).toEqual([["italic"]]);
    wrapper.unmount();
  });
});
