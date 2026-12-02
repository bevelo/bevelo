// What TokenInput offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TokenInput, createTokenInputController } from "../src/token-input";

let dispose: (() => void) | undefined;
const tokens = [{ id: "a", label: "Alpha" }, { id: "b", label: "Beta" }];

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const editorOf = (root: ParentNode): HTMLInputElement => root.querySelector("[data-part='input-editor']") as HTMLInputElement;
const typeAndEnter = (editor: HTMLInputElement, text: string): void => {
  editor.focus();
  editor.value = text;
  editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
};

describe("capability parity: Solid TokenInput", () => {
  it("capability(token-input.controller) reads, removes and focuses through the controller", () => {
    const onChange = vi.fn();
    const controller = createTokenInputController();
    const view = renderView(() => <TokenInput label="Tags" tokens={tokens} onChange={onChange} controller={controller} />);
    const api = () => controller;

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
    const view = renderView(() => <TokenInput label="Tags" tokens={tokens} onChange={onChange} onSubmit={onSubmit} />);

    typeAndEnter(editorOf(view), "");
    
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toHaveLength(2);
    typeAndEnter(editorOf(view), "Gamma");
    
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();

  });

  it("capability(token-input.readOnly) refuses adds and removes", () => {
    const onChange = vi.fn();
    const view = renderView(() => <TokenInput label="Tags" tokens={tokens} onChange={onChange} readOnly />);

    typeAndEnter(editorOf(view), "Gamma");
    
    (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    
    expect(onChange).not.toHaveBeenCalled();
    expect(editorOf(view).readOnly).toBe(true);
    expect((view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).disabled).toBe(true);

  });

  it("capability(token-input.renderToken) renders each chip from renderToken", () => {
    const view = renderView(() => <TokenInput label="Tags" tokens={tokens} renderToken={(token) => `#${token.label}`} />);

    expect([...view.querySelectorAll("[data-token-label]")].map((label) => label.textContent)).toEqual(["#Alpha", "#Beta"]);

  });
});
