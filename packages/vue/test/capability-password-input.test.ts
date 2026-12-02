// What PasswordInput offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { PasswordInput } from "../src/password-input";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { reveal(): void; hide(): void; setVisible(next: boolean): void; toggleVisible(): void; isVisible(): boolean; revealed(): boolean; capsLock(): boolean; getValue(): string; setValue(next: string): void; clear(): void; focus(): void };

function mountField(props: Record<string, unknown>, slots: Record<string, unknown> = {}) {
  const handle = ref<{ api: Api } | null>(null);
  const wrapper = mount(
    defineComponent({ setup: () => () => h(PasswordInput as never, { ...props, ref: handle } as never, slots as never) }),
    { attachTo: document.body },
  );
  return { wrapper, api: (): Api => (handle.value as { api: Api }).api };
}

describe("capability parity: Vue PasswordInput", () => {
  it("capability(password-input.field) puts the form and validity attributes on the native input", () => {
    const { wrapper } = mountField({ name: "pw", form: "signup", autocomplete: "new-password", required: true, readOnly: true, invalid: true });
    const input = wrapper.find("input").element as HTMLInputElement;
    expect(input.name).toBe("pw");
    expect(input.getAttribute("form")).toBe("signup");
    expect(input.getAttribute("autocomplete")).toBe("new-password");
    expect(input.required).toBe(true);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("capability(password-input.visibleChange) reports each reveal and hide", async () => {
    const onVisibleChange = vi.fn();
    const { wrapper } = mountField({ onVisibleChange });
    await wrapper.find("button").trigger("click");
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    await wrapper.find("button").trigger("click");
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    expect(onVisibleChange).toHaveBeenCalledTimes(2);
  });

  it("capability(password-input.controller) reveals, reads and clears through the exposed api", async () => {
    const onChange = vi.fn();
    const { wrapper, api } = mountField({ defaultValue: "secret", onChange });
    expect(api().getValue()).toBe("secret");
    api().setVisible(true);
    await nextTick();
    expect(api().isVisible()).toBe(true);
    expect(api().revealed()).toBe(true);
    expect(wrapper.find("input").attributes("type")).toBe("text");
    api().toggleVisible();
    await nextTick();
    expect(api().isVisible()).toBe(false);
    expect(api().capsLock()).toBe(false);
    api().clear();
    expect(onChange).toHaveBeenLastCalledWith("");
    api().focus();
    expect(document.activeElement).toBe(wrapper.find("input").element);
  });

  it("capability(password-input.toggleContent) renders the toggle slot from the visibility", async () => {
    const { wrapper } = mountField({}, { toggle: ({ visible }: { visible: boolean }) => (visible ? "Mask" : "Peek") });
    expect(wrapper.find("button").text()).toBe("Peek");
    await wrapper.find("button").trigger("click");
    expect(wrapper.find("button").text()).toBe("Mask");
  });
});
