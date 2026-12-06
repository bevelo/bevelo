// What Input and Textarea offer beyond their primitives' options, on Vue: the
// field api a template ref reaches.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Input } from "../src/input";
import { InputGroup } from "../src/input-group";
import { Textarea } from "../src/textarea";

afterEach(() => {
  document.body.innerHTML = "";
});

interface FieldApi {
  value(): string;
  setValue(next: string): void;
  enter(): void;
  clear(): void;
  focus(): void;
}

function mountField(component: unknown, props: Record<string, unknown>) {
  const handle = ref<{ api: FieldApi } | null>(null);
  const wrapper = mount(
    defineComponent({ setup: () => () => h(component as never, { ...props, ref: handle } as never) }),
    { attachTo: document.body },
  );
  return { wrapper, api: (): FieldApi => (handle.value as { api: FieldApi }).api };
}

describe.each([
  ["capability(input.controller) drives the value, Enter, clear and focus", Input, "input"],
  ["capability(textarea.controller) drives the value, Enter, clear and focus", Textarea, "textarea"],
] as const)("capability parity: Vue field api", (title, component, selector) => {
  it(title, async () => {
    const onChange = vi.fn();
    const onEnter = vi.fn();
    const { wrapper, api } = mountField(component, { label: "Note", defaultValue: "a", clearable: true, onChange, onEnter });
    const control = wrapper.find(selector).element as HTMLInputElement;
    api().setValue("hello");
    await nextTick();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("hello", expect.objectContaining({ reason: "imperative" }));
    else expect(onChange).toHaveBeenLastCalledWith("hello");
    expect(api().value()).toBe("hello");
    expect(control.value).toBe("hello");
    api().enter();
    expect(onEnter).toHaveBeenLastCalledWith("hello");
    api().clear();
    await nextTick();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("", expect.objectContaining({ reason: expect.any(String) }));
    else expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(control);
    control.blur();
    api().focus();
    expect(document.activeElement).toBe(control);
  });
});

describe("capability parity: Vue InputGroup", () => {
  it("capability(input-group.buttonClick) reports the trailing button's press", async () => {
    const onButtonClick = vi.fn();
    const wrapper = mount(InputGroup, { props: { buttonLabel: "Search", onButtonClick }, attachTo: document.body });
    await wrapper.find("button").trigger("click");
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(onButtonClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });
});
