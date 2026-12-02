// What TokenInput offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createSignal } from "solid-js";
import {
  TokenInput,
  createTokenInputController,
  createTokenInputSegmentsController,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "../src/token-input";
import type { TokenInputValue } from "../src/token-input";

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

  const file = { id: "a", type: "file", value: "a.ts", label: "a.ts" };
  const press = (target: HTMLElement, init: KeyboardEventInit): void => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  };

  it("capability(token-input.segments) holds text and tokens, edits through the controller and the keys, and undoes", () => {
    const onChange = vi.fn();
    const controller = createTokenInputSegmentsController();
    const view = renderView(() => (
      <TokenInput label="Prompt" defaultValue={["Hi ", file]} onChange={onChange} controller={controller}>
        <TokenInputEditor />
      </TokenInput>
    ));
    expect(view.querySelector("[data-part='input-text']")?.textContent).toBe("Hi ");
    expect(view.querySelector("[data-part='input-token']")?.getAttribute("data-token-type")).toBe("file");
    expect(view.querySelector("[data-slot='token-input']")?.getAttribute("role")).toBe("group");

    controller.insert({ type: "file", value: "b.ts", label: "b.ts" }, { at: "end" });
    expect(onChange).toHaveBeenLastCalledWith(
      ["Hi ", file, { type: "file", value: "b.ts", label: "b.ts", id: "file-b.ts" }],
      { reason: "insert", removed: [] },
    );
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(2);
    controller.updateToken("a", { label: "A" });
    expect(onChange.mock.lastCall?.[1].reason).toBe("update");

    const editor = editorOf(view);
    editor.focus();
    press(editor, { key: "Backspace" });
    expect(onChange.mock.lastCall?.[1]).toEqual({ reason: "remove", removed: [expect.objectContaining({ id: "file-b.ts" })] });
    press(editor, { key: "z", ctrlKey: true });
    expect(onChange.mock.lastCall?.[1].reason).toBe("undo");
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(2);
  });

  it("capability(token-input.segments) renders a controlled value the host owns", () => {
    const [value, setValue] = createSignal<TokenInputValue>([file]);
    const controller = createTokenInputSegmentsController();
    const view = renderView(() => (
      <TokenInput label="Prompt" value={value()} onChange={() => {}} controller={controller}>
        <TokenInputEditor />
      </TokenInput>
    ));
    controller.clear();
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(1);
    setValue([]);
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(0);
  });

  it("capability(token-input.segmentParts) renders tokens from parts, removes from them and submits the editor's text", () => {
    const onSubmit = vi.fn();
    const view = renderView(() => (
      <TokenInput
        label="Prompt"
        defaultValue={[file]}
        onSubmit={onSubmit}
        renderToken={(token) => (
          <TokenInputToken>
            #{token.label}
            <TokenInputTokenRemove />
          </TokenInputToken>
        )}
      >
        <TokenInputEditor />
      </TokenInput>
    ));
    expect(view.querySelector("[data-part='input-token']")?.textContent).toContain("#a.ts");
    expect(view.querySelector("[data-part='input-token-remove']")?.getAttribute("aria-label")).toBe("Remove a.ts");
    const editor = editorOf(view);
    editor.value = " please";
    press(editor, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith([file, " please"]);
    (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    expect(view.querySelector("[data-part='input-token']")).toBeNull();
    expect(document.activeElement).toBe(editor);
  });
});
