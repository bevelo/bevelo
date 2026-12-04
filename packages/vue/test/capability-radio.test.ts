// What Radio offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Radio } from "../src/radio";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { value(): string; select(value: string): void; setValue(next: string | null): void };
const items = [{ value: "s", label: "Small" }, { value: "l", label: "Large" }];

describe("capability parity: Vue Radio", () => {
  it("capability(radio.controller) chooses and clears through the exposed api", async () => {
    const onChange = vi.fn();
    const handle = ref<{ api: Api } | null>(null);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Radio as never, { label: "Size", items, onChange, ref: handle } as never) }),
      { attachTo: document.body },
    );
    const api = (): Api => (handle.value as { api: Api }).api;
    const view = wrapper.element.parentElement as HTMLElement;

    api().setValue("l");
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith("l", expect.objectContaining({ reason: expect.any(String) }));
    expect(api().value()).toBe("l");
    expect(view.querySelectorAll("[role='radio']")[1]?.getAttribute("aria-checked")).toBe("true");

  });

  it("capability(radio.form) joins every hidden radio to a form elsewhere", () => {
    const wrapper = mount(Radio, { props: { label: "Size", items, name: "size", form: "order" }, attachTo: document.body });
    const view = wrapper.element.parentElement as HTMLElement;

    const carriers = [...view.querySelectorAll("input[type='radio']")] as HTMLInputElement[];
    expect(carriers).toHaveLength(2);
    expect(carriers.map((carrier) => carrier.getAttribute("form"))).toEqual(["order", "order"]);

  });

  it("capability(radio.itemContent) renders each radio's content from the item slot", () => {
    const wrapper = mount(Radio, {
      props: { label: "Size", items },
      slots: { item: ({ item }: { item: { label: string } }) => `${item.label}!` },
      attachTo: document.body,
    });
    const view = wrapper.element.parentElement as HTMLElement;

    expect([...view.querySelectorAll("[data-label]")].map((text) => text.textContent)).toEqual(["Small!", "Large!"]);
  });
});
