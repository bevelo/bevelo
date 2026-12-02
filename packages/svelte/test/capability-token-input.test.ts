// What TokenInput offers beyond its primitive's options, on Svelte.
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import TokenInput from "../src/token-input.svelte";

type Api = { getValue(): unknown[]; getLabel(): string; removeToken(id: string): void; focus(): void };
const tokens = [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }];

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

const editorOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-editor']") as HTMLInputElement;
const typeAndEnter = (editor: HTMLInputElement, text: string): void => {
  editor.focus();
  editor.value = text;
  editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  flushSync();
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
};

function mountField(props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const view = document.createElement("div");
  document.body.append(view);
  const app = mount(TokenInput, { target: view, props: { label: "Tags", tokens, ...props } }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view, api: () => app.api() };
}

describe("capability parity: Svelte TokenInput", () => {
  it("capability(token-input.controller) reads, removes and focuses through the exported api", () => {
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

  it("capability(token-input.submit) reports onSubmit on Enter in an empty editor", () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const { view } = mountField({ onChange, onSubmit });

    typeAndEnter(editorOf(view), "");
    flushSync();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toHaveLength(2);
    typeAndEnter(editorOf(view), "Gamma");
    flushSync();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();

  });

  it("capability(token-input.readOnly) refuses adds and removes", () => {
    const onChange = vi.fn();
    const { view } = mountField({ onChange, readOnly: true });

    typeAndEnter(editorOf(view), "Gamma");
    flushSync();
    (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    flushSync();
    expect(onChange).not.toHaveBeenCalled();
    expect(editorOf(view).readOnly).toBe(true);
    expect((view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).disabled).toBe(true);

  });

  it("capability(token-input.renderToken) renders each chip from the token snippet", () => {
    const token = createRawSnippet((entry: () => { label: string }) => ({ render: () => `<span>#${entry().label}</span>` }));
    const { view } = mountField({ token });

    expect([...view.querySelectorAll("[data-token-label]")].map((label) => label.textContent)).toEqual(["#Alpha", "#Beta"]);

  });
});
