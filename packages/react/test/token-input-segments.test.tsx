// TokenInput with composed children: mixed text and token segments.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createTokenInputController,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "../src/token-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = { id: "a", type: "file", value: "a.ts", label: "a.ts" };
const roots: (() => void)[] = [];

afterEach(() => {
  for (const unmount of roots.splice(0)) act(unmount);
  document.body.innerHTML = "";
});

function render(node: ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  roots.push(() => root.unmount());
  return host;
}

const editorOf = (view: ParentNode) => view.querySelector("[data-part='input-editor']") as HTMLInputElement;
const press = (target: HTMLElement, init: KeyboardEventInit) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });

describe("TokenInput segments", () => {
  it("renders text and tokens, edits through the controller and undoes", () => {
    const onChange = vi.fn();
    const controller = createTokenInputController();
    const view = render(
      <TokenInput label="Prompt" defaultValue={["Hi ", file]} controller={controller} onChange={onChange}>
        <TokenInputEditor />
      </TokenInput>,
    );
    expect(view.querySelector("[data-part='input-text']")?.textContent).toBe("Hi ");
    expect(view.querySelector("[data-part='input-token']")?.getAttribute("data-token-type")).toBe("file");

    act(() => controller.insert({ type: "file", value: "b.ts", label: "b.ts" }, { at: "end" }));
    expect(onChange).toHaveBeenLastCalledWith(
      ["Hi ", file, { type: "file", value: "b.ts", label: "b.ts", id: "file-b.ts" }],
      { reason: "insert", removed: [] },
    );
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(2);

    const editor = editorOf(view);
    editor.focus();
    press(editor, { key: "Backspace" });
    expect(onChange.mock.lastCall?.[1]).toEqual({ reason: "remove", removed: [expect.objectContaining({ id: "file-b.ts" })] });
    press(editor, { key: "z", ctrlKey: true });
    expect(onChange.mock.lastCall?.[1].reason).toBe("undo");
    expect(view.querySelectorAll("[data-part='input-token']")).toHaveLength(2);
  });

  it("removes from a composed token and submits the editor's text with the value", () => {
    const onSubmit = vi.fn();
    const view = render(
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
      </TokenInput>,
    );
    expect(view.querySelector("[data-part='input-token']")?.textContent).toContain("#a.ts");
    const editor = editorOf(view);
    editor.value = " please";
    press(editor, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith([file, " please"]);
    act(() => (view.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click());
    expect(view.querySelector("[data-part='input-token']")).toBeNull();
  });
});
