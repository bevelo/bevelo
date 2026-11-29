// Uncontrolled interaction on the Vue headless path: an absent controlled prop
// is absence, not "controlled off" — Vue casts a missing Boolean prop to false,
// and every tri-state here proved that wrong once. These tests click instead of
// mount, because the example smoke tests cannot tell the difference.

import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vite-plus/test";
import { Switch } from "../src/switch";
import { Checkbox } from "../src/checkbox";
import { Toggle } from "../src/toggle";
import { Collapsible } from "../src/collapsible";

describe("uncontrolled interaction", () => {
  it("switch toggles on click without a controlled prop", async () => {
    const onCheckedChange = vi.fn();
    const wrapper = mount(Switch, { props: { onCheckedChange } });
    const control = wrapper.element as HTMLElement;
    expect(control.getAttribute("data-state") ?? control.getAttribute("aria-checked")).not.toBe("true");
    control.click();
    await wrapper.vm.$nextTick();
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(onCheckedChange).toHaveBeenCalled();
    wrapper.unmount();
  });

  it("checkbox toggles on click without a controlled prop", async () => {
    // Attached: jsdom only runs a checkbox's activation behaviour (the change
    // event the machine reads) on a connected input.
    const wrapper = mount(Checkbox, { attachTo: document.body });
    // The native shape: the input inside holds the state and reads `change`.
    const input = wrapper.element.querySelector("input[type=checkbox]") as HTMLInputElement;
    expect(input).not.toBeNull();
    input.click();
    await wrapper.vm.$nextTick();
    const box = document.body.querySelector("[data-slot=checkbox]") as HTMLElement;
    expect(box.getAttribute("data-state")).toBe("checked");
    wrapper.unmount();
  });

  it("toggle presses on click without a controlled prop", async () => {
    const wrapper = mount(Toggle, { props: { label: "Bold" } });
    const control = wrapper.element as HTMLElement;
    control.click();
    await wrapper.vm.$nextTick();
    expect(control.getAttribute("aria-pressed")).toBe("true");
    wrapper.unmount();
  });

  it("collapsible opens on trigger click without a controlled prop", async () => {
    const wrapper = mount(Collapsible, {
      props: { label: "More" },
      slots: { default: () => "the panel words" },
    });
    const trigger = wrapper.element.querySelector("[data-part=trigger], button") as HTMLElement;
    trigger.click();
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("the panel words");
    wrapper.unmount();
  });

  it("a controlled switch does not toggle itself, only reports", async () => {
    const onCheckedChange = vi.fn();
    const wrapper = mount(Switch, { props: { checked: false, onCheckedChange } });
    const control = wrapper.element as HTMLElement;
    control.click();
    await wrapper.vm.$nextTick();
    // The host never answered: the state stays as the host wrote it.
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(onCheckedChange).toHaveBeenCalled();
    wrapper.unmount();
  });
});
