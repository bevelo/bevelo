// What Slider offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Slider } from "../src/slider";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { readonly value: number; setValue(next: number): void; getValue(): number; focus(thumb?: number): void };

describe("capability parity: Vue Slider", () => {
  it("capability(slider.controller) sets, reads and focuses through the exposed api", async () => {
    const onChange = vi.fn();
    const handle = ref<{ api: Api } | null>(null);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Slider as never, { label: "Volume", onChange, ref: handle } as never) }),
      { attachTo: document.body },
    );
    const api = (): Api => (handle.value as { api: Api }).api;
    const view = wrapper.element.parentElement as HTMLElement;

    api().setValue(40);
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(40, expect.objectContaining({ reason: "imperative" }));
    expect(api().getValue()).toBe(40);
    expect(view.querySelector<HTMLInputElement>("input[type='range']")?.value).toBe("40");
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input[type='range']"));

  });

  it("capability(slider.form) joins the hidden carrier to a form elsewhere", () => {
    const wrapper = mount(Slider, { props: { label: "Volume", name: "volume", form: "settings", defaultValue: 30 }, attachTo: document.body });
    const carrier = wrapper.find("input[type='hidden']").element as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("settings");
    expect(carrier.name).toBe("volume");
  });

  it("capability(slider.thumbContent) renders the thumb slot from the thumb's state", () => {
    const wrapper = mount(Slider, {
      props: { label: "Volume", defaultValue: 30 },
      slots: { thumb: (state: { thumbValue: number }) => `${state.thumbValue}%` },
      attachTo: document.body,
    });
    expect(wrapper.find("[data-part='thumb']").text()).toBe("30%");
  });
});
