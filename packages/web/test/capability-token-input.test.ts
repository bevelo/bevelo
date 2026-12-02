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

  const file = { id: "a", type: "file", value: "a.ts", label: "a.ts" };
  const press = (target: HTMLElement, init: KeyboardEventInit): void => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  };
  type Root = HTMLElement & {
    value: unknown;
    defaultValue: unknown;
    renderToken: unknown;
    readonly api: {
      insert(segment: unknown, options?: unknown): void;
      updateToken(id: string, patch: unknown): void;
      clear(): void;
    };
  };

  function mountRoot(setup: (root: Root) => void, attributes = ""): { root: Root; onChange: ReturnType<typeof vi.fn>; onSubmit: ReturnType<typeof vi.fn> } {
    const form = document.createElement("form");
    form.innerHTML = `<bevelo-token-input-root label="Prompt" name="prompt" ${attributes}><div data-part="segments"></div><input data-part="input-editor"></bevelo-token-input-root>`;
    const root = form.firstElementChild as Root;
    setup(root);
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    root.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    root.addEventListener("bevelo-submit", (event) => onSubmit((event as CustomEvent).detail));
    document.body.append(form);
    return { root, onChange, onSubmit };
  }

  it("capability(token-input.segments) holds text and tokens, edits through the api and the keys, and undoes", () => {
    const { root, onChange } = mountRoot((element) => {
      element.defaultValue = ["Hi ", file];
    });
    expect(root.querySelector("[data-part='input-text']")?.textContent).toBe("Hi ");
    expect(root.querySelector("[data-part='input-token']")?.getAttribute("data-token-type")).toBe("file");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Prompt");

    root.api.insert({ type: "file", value: "b.ts", label: "b.ts" }, { at: "end" });
    expect(onChange).toHaveBeenLastCalledWith({
      value: ["Hi ", file, { type: "file", value: "b.ts", label: "b.ts", id: "file-b.ts" }],
      reason: "insert",
      removed: [],
    });
    expect(root.querySelectorAll("[data-part='input-token']")).toHaveLength(2);
    root.api.updateToken("a", { label: "A" });
    expect(onChange.mock.lastCall?.[0].reason).toBe("update");

    const editor = editorOf(root);
    editor.focus();
    press(editor, { key: "Backspace" });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ reason: "remove", removed: [expect.objectContaining({ id: "file-b.ts" })] });
    press(editor, { key: "z", ctrlKey: true });
    expect(onChange.mock.lastCall?.[0].reason).toBe("undo");
    expect(root.querySelectorAll("[data-part='input-token']")).toHaveLength(2);
  });

  it("capability(token-input.segments) leaves a controlled value to the host and submits the text with the form", () => {
    // jsdom attaches ElementInternals without the form-value half; record what the element hands it.
    let submitted: unknown;
    const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
    const original = proto["setFormValue"];
    proto["setFormValue"] = (value: unknown) => {
      submitted = value;
    };
    try {
      const { root } = mountRoot((element) => {
        element.value = ["Ask ", file];
      });
      const editor = editorOf(root);
      editor.value = " now";
      editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
      expect(submitted).toBe("Ask a.ts now");
    } finally {
      proto["setFormValue"] = original;
    }
    const { root, onChange } = mountRoot((element) => {
      element.value = ["Ask ", file];
    });
    root.api.clear();
    expect(onChange).toHaveBeenLastCalledWith({ value: [], reason: "clear", removed: [file] });
    expect(root.querySelectorAll("[data-part='input-token']")).toHaveLength(1);
    root.value = [];
    expect(root.querySelectorAll("[data-part='input-token']")).toHaveLength(0);
  });

  it("capability(token-input.segmentParts) renders tokens from renderToken, removes from them and submits the editor's text", () => {
    const { root, onSubmit } = mountRoot((element) => {
      element.defaultValue = [file];
      element.renderToken = (token: { label: string }) => {
        const remove = document.createElement("button");
        remove.setAttribute("data-part", "input-token-remove");
        return [`#${token.label}`, remove];
      };
    });
    expect(root.querySelector("[data-part='input-token']")?.textContent).toContain("#a.ts");
    expect(root.querySelector("[data-part='input-token-remove']")?.getAttribute("aria-label")).toBe("Remove a.ts");
    const editor = editorOf(root);
    editor.value = " please";
    press(editor, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith({ value: [file, " please"] });
    (root.querySelector("[data-part='input-token-remove']") as HTMLButtonElement).click();
    expect(root.querySelector("[data-part='input-token']")).toBeNull();
    expect(document.activeElement).toBe(editor);
  });
});
