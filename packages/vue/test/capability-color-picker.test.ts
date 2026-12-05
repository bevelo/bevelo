// What the Vue colour picker offers beyond the primitive's options: the
// composed parts and the exposed api.

import { mount } from "@vue/test-utils";
import type { VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h, nextTick } from "vue";
import {
  ColorPicker,
  ColorPickerAlphaThumb,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerSlider,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "../src/index";
import type { ColorPickerApi } from "../src/index";

const wrappers: VueWrapper[] = [];

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
  document.body.innerHTML = "";
});

describe("Vue ColorPicker capabilities", () => {
  it("capability(color-picker.parts) renders host-placed parts inline and commits through them", async () => {
    const onChange = vi.fn();
    const wrapper = mount(ColorPicker, {
      attachTo: document.body,
      props: {
        parts: true,
        defaultValue: "#ff0000",
        presets: ["#0000ff"],
        label: "Accent",
        onChange,
      },
      slots: {
        default: () => [
          h(ColorPickerArea, { class: "pad" }, () => [h(ColorPickerAreaThumb)]),
          h(ColorPickerSlider, { channel: "alpha" }, () => [h(ColorPickerAlphaThumb)]),
          h(ColorPickerSwatches, null, () => [h(ColorPickerSwatchItem, { value: "#0000ff" })]),
          h(ColorPickerChannelInput, { channel: "green" }),
        ],
      },
    });
    wrappers.push(wrapper);
    await nextTick();
    const view = wrapper.element.parentElement as HTMLElement;
    const root = view.querySelector('[data-slot="color-picker"]') as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Accent");
    expect(view.querySelector("[data-trigger]")).toBeNull();
    expect(view.querySelector('[data-part="area"]')?.classList.contains("pad")).toBe(true);
    expect(view.querySelector('[data-part="area"] [data-part="area-thumb"]')).not.toBeNull();
    expect(
      view.querySelector('[data-part="alpha-slider"] [data-part="alpha-slider-thumb"]'),
    ).not.toBeNull();

    (view.querySelector('[data-part="swatch-item"]') as HTMLElement).click();
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));

    const green = view.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    green.value = "255";
    green.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith("#00ffff", expect.objectContaining({ reason: "channel-input" }));
    expect(root.getAttribute("data-color")).toBe("#00ffff");
  });

  it("capability(color-picker.controller) opens, sets a colour by text and focuses through the exposed api", async () => {
    const onChange = vi.fn();
    const wrapper = mount(ColorPicker, {
      attachTo: document.body,
      props: { label: "Accent", onChange },
    });
    wrappers.push(wrapper);
    await nextTick();
    const api = (wrapper.vm as unknown as { api: ColorPickerApi }).api;
    const trigger = document.querySelector("[data-trigger]") as HTMLElement;

    api.open();
    await nextTick();
    expect(api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    api.close();
    await nextTick();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    api.setValue("rgb(0, 128, 255)");
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith("#0080ff", expect.objectContaining({ reason: "imperative" }));
    expect(api.value()).toBe("#0080ff");
    api.setValue("not a colour");
    expect(api.value()).toBe("#0080ff");
    expect(onChange).toHaveBeenCalledTimes(1);

    api.focus();
    expect(document.activeElement).toBe(trigger);
  });
});
