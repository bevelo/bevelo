// What the form controls offer beyond their primitives' options, on Vue: the
// imperative api a template ref reaches, form-carrier attributes, compound
// groups and custom rendering.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Switch } from "../src/switch";

afterEach(() => {
  document.body.innerHTML = "";
});

/** Mounts `component` with a template ref and returns the wrapper and the exposed api. */
function mountWithApi<Api>(component: unknown, props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const handle = ref<{ api: Api } | null>(null);
  const wrapper = mount(
    defineComponent({
      setup: () => () => h(component as never, { ...props, ref: handle } as never, slots as never),
    }),
    { attachTo: document.body },
  );
  const api = (): Api => {
    if (handle.value === null) throw new Error("no component instance");
    return handle.value.api as Api;
  };
  return { wrapper, api };
}

describe("capability parity: Vue form controls", () => {
  it("capability(switch.controller) toggles and sets through the exposed api", async () => {
    const onChange = vi.fn();
    const { wrapper, api } = mountWithApi<{ toggle(): void; checked(): boolean; setChecked(next: boolean): void }>(Switch, {
      ariaLabel: "Wi-Fi",
      onChange,
    });
    api().toggle();
    await nextTick();
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(api().checked()).toBe(true);
    expect(wrapper.find("[role='switch']").attributes("aria-checked")).toBe("true");
    api().setChecked(false);
    await nextTick();
    expect(api().checked()).toBe(false);
    expect(wrapper.find("[role='switch']").attributes("aria-checked")).toBe("false");
  });

  it("capability(switch.required) marks the form carrier required", () => {
    const { wrapper } = mountWithApi(Switch, { ariaLabel: "Terms", name: "terms", required: true });
    const carrier = wrapper.find("input").element as HTMLInputElement;
    expect(carrier.required).toBe(true);
    expect(carrier.checkValidity()).toBe(false);
    expect(wrapper.find("[role='switch']").attributes("required")).toBeUndefined();
  });
});
