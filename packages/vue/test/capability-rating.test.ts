// What Rating offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Rating } from "../src/rating";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { readonly value: number; readonly previewed: number | null; setValue(next: number | null): void; preview(index: number | null): void; getValue(): number; focus(): void };

describe("capability parity: Vue Rating", () => {
  it("capability(rating.controller) sets, previews, clears and focuses through the exposed api", async () => {
    const onChange = vi.fn();
    const handle = ref<{ api: Api } | null>(null);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Rating as never, { onChange, ref: handle } as never) }),
      { attachTo: document.body },
    );
    const api = (): Api => (handle.value as { api: Api }).api;
    const view = wrapper.element.parentElement as HTMLElement;

    api().setValue(3);
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(api().value).toBe(3);
    expect(api().getValue()).toBe(3);
    expect(view.querySelector("[role='slider']")?.getAttribute("aria-valuenow")).toBe("3");
    api().preview(1);
    await nextTick();
    expect(api().previewed).toBe(1);
    api().preview(null);
    api().setValue(null);
    await nextTick();
    expect(api().getValue()).toBe(0);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("[role='slider']"));

  });

  it("capability(rating.starContent) renders each star from the star slot", () => {
    const wrapper = mount(Rating, {
      props: { value: 2, max: 3 },
      slots: { star: (star: { highlighted: boolean; state: string }) => (star.state === "filled" ? "on" : "off") },
      attachTo: document.body,
    });
    const view = wrapper.element.parentElement as HTMLElement;

    const stars = view.querySelectorAll("[data-part='star']");
    expect(stars).toHaveLength(3);
    expect([...stars].map((star) => star.textContent)).toEqual(["on", "on", "off"]);

  });
});
