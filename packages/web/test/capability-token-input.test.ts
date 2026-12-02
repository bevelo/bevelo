// What <bevelo-token-input> offers beyond its primitive's options.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

type Api = { getValue(): unknown[]; getLabel(): string; removeToken(id: string): void; focus(): void };
const tokens = [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }];

afterEach(() => {
  document.body.innerHTML = "";
});

const editorOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-editor']") as HTMLInputElement;
const typeAndEnter = (editor: HTMLInputElement, text: string): void => {
  editor.focus();
  editor.value = text;
  editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
};

type Field = HTMLElement & { readonly api: Api; tokens: unknown; renderToken?: unknown };

function mountField(attributes: string, setup: (element: Field) => void = () => {}): { view: Field; onChange: ReturnType<typeof vi.fn>; onSubmit: ReturnType<typeof vi.fn> } {
  const host = document.createElement("div");
  host.innerHTML = `<bevelo-token-input label="Tags" ${attributes}></bevelo-token-input>`;
  document.body.append(host);
  const view = host.firstElementChild as unknown as Field;
  view.tokens = tokens;
  setup(view);
  flush();
  const onChange = vi.fn();
  const onSubmit = vi.fn();
  view.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
  view.addEventListener("bevelo-submit", (event) => onSubmit((event as CustomEvent).detail));
  return { view, onChange, onSubmit };
}

describe("capability parity: <bevelo-token-input>", () => {
  it("capability(token-input.controller) reads, removes and focuses through the api getter", () => {
    const { view, onChange } = mountField("");
    const api = () => view.api;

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

  it("capability(token-input.submit) dispatches bevelo-submit on Enter in an empty editor", () => {
    const { view, onChange, onSubmit } = mountField("");

    typeAndEnter(editorOf(view), "");
    flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toHaveLength(2);
    typeAndEnter(editorOf(view), "Gamma");
    flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();

  });

  it("capability(token-input.readOnly) refuses adds and removes", () => {
    const { view, onChange } = mountField("read-only");

    typeAndEnter(editorOf(view), "Gamma");
    flush();
    (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    flush();
    expect(onChange).not.toHaveBeenCalled();
    expect(editorOf(view).readOnly).toBe(true);
    expect((view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).disabled).toBe(true);

  });

  it("capability(token-input.renderToken) renders each chip from the renderToken property", () => {
    const { view } = mountField("", (element) => {
      element.renderToken = (token: { label: string }) => `#${token.label}`;
    });

    expect([...view.querySelectorAll("[data-token-label]")].map((label) => label.textContent)).toEqual(["#Alpha", "#Beta"]);

  });
});
