// What NumberInput offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { NumberInput, NumberInputScrubArea } from "../src/number-input";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { focus(): void; increment(options?: number | { large?: boolean }): void; decrement(options?: number | { large?: boolean }): void; setValue(next: number | null): void; getValue(): number | null };

function drag(area: Element, from: number, to: number): void {
  const make = (type: string, clientX: number): Event => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };
  area.dispatchEvent(make("pointerdown", from));
  area.dispatchEvent(make("pointermove", to));
  area.dispatchEvent(make("pointerup", to));
}

describe("capability parity: Vue NumberInput", () => {
  it("capability(number-input.controller) steps, sets, reads and focuses through the exposed api", async () => {
    const onChange = vi.fn();
    const handle = ref<{ api: Api } | null>(null);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(NumberInput as never, { defaultValue: 10, step: 1, largeStep: 5, label: "Qty", onChange, ref: handle } as never) }),
      { attachTo: document.body },
    );
    const api = (): Api => (handle.value as { api: Api }).api;
    const view = wrapper.element.parentElement as HTMLElement;

    api().increment();
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(11, expect.anything());
    api().increment({ large: true });
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(16, expect.anything());
    api().decrement(2);
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(14, expect.anything());
    api().setValue(3);
    await nextTick();
    expect(api().getValue()).toBe(3);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input:not([type='hidden'])"));

  });

  it("capability(number-input.form) joins the hidden carrier to a form elsewhere", () => {
    const wrapper = mount(NumberInput, { props: { name: "qty", form: "order", defaultValue: 2, label: "Qty" }, attachTo: document.body });
    const carrier = wrapper.find("input[type='hidden']").element as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("order");
    expect(carrier.name).toBe("qty");
  });

  it("capability(number-input.scrub) steps the value as a scrub area is dragged", async () => {
    const onChange = vi.fn();
    const wrapper = mount(NumberInput, {
      props: { defaultValue: 10, label: "Qty", onChange },
      slots: { default: () => h(NumberInputScrubArea, { pixelsPerStep: 8 }, { default: () => "Qty" }) },
      attachTo: document.body,
    });
    const view = wrapper.element.parentElement as HTMLElement;

    const area = view.querySelector("[data-slot='number-input-scrub-area'], [slot='scrub-area']") as HTMLElement;
    drag(area, 100, 124);
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(13, expect.anything());

  });
});
