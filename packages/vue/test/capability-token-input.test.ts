// What TokenInput offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { TokenInput } from "../src/token-input";

afterEach(() => {
  document.body.innerHTML = "";
});

type Api = { getValue(): unknown[]; getLabel(): string; removeToken(id: string): void; focus(): void };
const tokens = [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }];

const editorOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-editor']") as HTMLInputElement;
const typeAndEnter = (editor: HTMLInputElement, text: string): void => {
  editor.focus();
  editor.value = text;
  editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
};

function mountField(props: Record<string, unknown>, slots: Record<string, unknown> = {}) {
  const handle = ref<{ api: Api } | null>(null);
  const wrapper = mount(
    defineComponent({ setup: () => () => h(TokenInput as never, { label: "Tags", tokens, ...props, ref: handle } as never, slots as never) }),
    { attachTo: document.body },
  );
  return { view: wrapper.element.parentElement as HTMLElement, api: (): Api => (handle.value as { api: Api }).api };
}

describe("capability parity: Vue TokenInput", () => {
  it("capability(token-input.controller) reads, removes and focuses through the exposed api", () => {
    const onChange = vi.fn();
    const { view, api } = mountField({ onChange });

    expect(api().getValue()).toEqual([
      { id: "a", type: "token", value: "a", label: "Alpha" },
      { id: "b", type: "token", value: "b", label: "Beta" },
    ]);
    expect(api().getLabel()).toBe("Alpha, Beta");
    api().removeToken("a");
    expect(onChange).toHaveBeenLastCalledWith([{ id: "b", label: "Beta" }]);
    api().focus();
    expect(document.activeElement).toBe(editorOf(view));

  });

  it("capability(token-input.submit) emits submit on Enter in an empty editor", async () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const { view } = mountField({ onChange, onSubmit });

    typeAndEnter(editorOf(view), "");
    await nextTick();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toHaveLength(2);
    typeAndEnter(editorOf(view), "Gamma");
    await nextTick();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();

  });

  it("capability(token-input.readOnly) refuses adds and removes", async () => {
    const onChange = vi.fn();
    const { view } = mountField({ onChange, readOnly: true });

    typeAndEnter(editorOf(view), "Gamma");
    await nextTick();
    (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    await nextTick();
    expect(onChange).not.toHaveBeenCalled();
    expect(editorOf(view).readOnly).toBe(true);
    expect((view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).disabled).toBe(true);

  });

  it("capability(token-input.renderToken) renders each chip from the token slot", () => {
    const { view } = mountField({}, { token: ({ token }: { token: { label: string } }) => `#${token.label}` });

    expect([...view.querySelectorAll("[data-token-label]")].map((label) => label.textContent)).toEqual(["#Alpha", "#Beta"]);

  });
});
