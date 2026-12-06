// TokenInput in both shapes. The list shape commits typed text as chips and
// offers suggestions; the compound shape renders host tokens around an editor,
// submits with Enter, and is driven through its controller (insert, update,
// remove, undo, clear). The text codecs round-trip segments.

import { act, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  createTokenInputController,
  fromText,
  toLabel,
  toText,
  type Token,
} from "../src/token-input";
import { Field, FieldLabel } from "../src/field";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

describe("TokenInput list shape", () => {
  it("renders chips for its tokens and removes one from its button", () => {
    const onChange = vi.fn();
    const view = render(
      <TokenInput
        label="Tags"
        tokens={[
          { id: "a", label: "alpha" },
          { id: "b", label: "beta" },
        ]}
        onChange={onChange}
      />,
    );
    const chips = [...view.container.querySelectorAll('[data-token-label]')].map((el) => el.textContent);
    expect(chips).toEqual(["alpha", "beta"]);
    const remove = view.container.querySelectorAll<HTMLElement>('[data-part="input-token-remove"]')[0] as HTMLElement;
    click(remove);
    expect(onChange).toHaveBeenLastCalledWith([{ id: "b", label: "beta" }]);
  });

  it("shows matching suggestions as the user types", () => {
    const onQueryChange = vi.fn();
    const view = render(<TokenInput label="Tags" suggestions={["react", "redux", "vue"]} onQueryChange={onQueryChange} />);
    const field = view.container.querySelector<HTMLInputElement>("input") as HTMLInputElement;
    type(field, "re");
    expect(onQueryChange).toHaveBeenLastCalledWith("re");
    const options = [...view.container.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    expect(options).toEqual(["react", "redux"]);
  });

  it("reports its tokens through the controller", () => {
    const controller = createTokenInputController();
    render(<TokenInput controller={controller} tokens={[{ id: "x", label: "Xray" }]} />);
    expect(controller.getValue()).toEqual([{ id: "x", type: "token", value: "x", label: "Xray" }]);
    expect(controller.getLabel()).toBe("Xray");
  });

  it("edits the host's token list through the controller", () => {
    const controller = createTokenInputController();
    const reports: (readonly { id: string; label: string }[])[] = [];
    function Host() {
      const [tokens, setTokens] = useState<readonly { id: string; label: string }[]>([
        { id: "a", label: "Alpha" },
      ]);
      return (
        <TokenInput
          label="Tags"
          controller={controller}
          tokens={tokens}
          onChange={(next) => {
            reports.push(next);
            setTokens(next);
          }}
        />
      );
    }
    const { container } = render(<Host />);
    const labels = () => controller.tokens().map((t) => t.label);

    act(() => controller.insert({ id: "b", type: "tag", value: "b", label: "Beta" }));
    act(() => controller.insert("Zero", { at: "start" }));
    expect(labels()).toEqual(["Zero", "Alpha", "Beta"]);
    act(() => controller.updateToken("b", { label: "Bravo" }));
    expect(labels()).toEqual(["Zero", "Alpha", "Bravo"]);
    act(() => controller.removeToken("a"));
    expect(labels()).toEqual(["Zero", "Bravo"]);
    act(() => controller.undo());
    expect(labels()).toEqual(["Zero", "Alpha", "Bravo"]);
    act(() => controller.clear());
    expect(labels()).toEqual([]);
    expect(reports).toHaveLength(6);

    act(() => controller.focus());
    expect(document.activeElement).toBe(container.querySelector("input"));
  });
});

function Prompt(props: Record<string, unknown>) {
  return (
    <TokenInput
      label="Prompt"
      renderToken={(token: Token) => (
        <TokenInputToken data-type={token.type}>
          {token.label}
          {typeof token.data?.["state"] === "string" ? `:${token.data["state"]}` : ""}
          <TokenInputTokenRemove aria-label={`Remove ${token.label}`} />
        </TokenInputToken>
      )}
      {...props}
    >
      <TokenInputEditor aria-label="Message" />
    </TokenInput>
  );
}

const tokenTexts = (root: ParentNode) =>
  [...root.querySelectorAll('[data-part="input-token"]')].map((el) => el.textContent?.replace("×", ""));

describe("TokenInput compound shape", () => {
  it("renders host tokens and removes one from its button", () => {
    const onChange = vi.fn();
    const view = render(
      <Prompt
        defaultValue={["Read ", { id: "f1", type: "file", value: "a.md", label: "a.md" }, { id: "f2", type: "file", value: "b.md", label: "b.md" }]}
        onChange={onChange}
      />,
    );
    const root = view.container.querySelector('[data-slot="token-input"]') as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Prompt");
    expect(tokenTexts(view.container)).toEqual(["a.md", "b.md"]);
    click(view.container.querySelector('[aria-label="Remove a.md"]') as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(
      ["Read ", { id: "f2", type: "file", value: "b.md", label: "b.md" }],
      { reason: "remove", removed: [{ id: "f1", type: "file", value: "a.md", label: "a.md" }] },
    );
    expect(tokenTexts(view.container)).toEqual(["b.md"]);
  });

  it("submits the value on Enter but not on Shift+Enter", () => {
    const onSubmit = vi.fn();
    const onKeyDown = vi.fn();
    const view = render(
      <TokenInput defaultValue={["hi"]} onSubmit={onSubmit}>
        <TokenInputEditor aria-label="Message" onKeyDown={onKeyDown} />
      </TokenInput>,
    );
    const editor = view.container.querySelector<HTMLInputElement>('[data-part="input-editor"]') as HTMLInputElement;
    press(editor, "Enter", { shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    const enter = press(editor, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledWith(["hi"]);
    expect(onKeyDown).toHaveBeenCalledTimes(2);
  });

  it("takes its name from the field around it, unless it has its own", () => {
    const view = render(
      <Field>
        <FieldLabel>Message</FieldLabel>
        <TokenInput>
          <TokenInputEditor />
        </TokenInput>
      </Field>,
    );
    const editor = view.container.querySelector('[data-part="input-editor"]') as HTMLElement;
    expect(document.getElementById(editor.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Message");
    view.rerender(
      <Field>
        <FieldLabel>Message</FieldLabel>
        <TokenInput>
          <TokenInputEditor aria-label="Own" />
        </TokenInput>
      </Field>,
    );
    expect(view.container.querySelector('[data-part="input-editor"]')?.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("leaves a key or a paste the host prevented alone", () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    const view = render(
      <TokenInput defaultValue={["hi"]} onSubmit={onSubmit} onChange={onChange}>
        <TokenInputEditor onKeyDown={(event) => event.preventDefault()} onPaste={(event) => event.preventDefault()} />
      </TokenInput>,
    );
    const editor = view.container.querySelector('[data-part="input-editor"]') as HTMLElement;
    press(editor, "Enter");
    expect(onSubmit).not.toHaveBeenCalled();
    document.getSelection()?.selectAllChildren(editor);
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(paste, { clipboardData: { getData: (type: string) => (type === "text/plain" ? "new" : "") } });
    act(() => {
      editor.dispatchEvent(paste);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("inserts, updates, removes, undoes and clears through its controller", () => {
    const controller = createTokenInputController();
    const onChange = vi.fn();
    const view = render(<Prompt controller={controller} onChange={onChange} />);
    act(() => controller.insert({ type: "skill", value: "lint", label: "lint" }));
    act(() => controller.insert({ id: "first", type: "file", value: "x.ts", label: "x.ts" }, { at: "start" }));
    expect(tokenTexts(view.container)).toEqual(["x.ts", "lint"]);
    expect(controller.tokens().map((t) => t.label)).toEqual(["x.ts", "lint"]);
    // An inserted token brings a space unless one follows it.
    expect(controller.getLabel()).toBe("x.ts lint ");
    act(() => controller.updateToken("first", { data: { state: "done" } }));
    expect(tokenTexts(view.container)).toEqual(["x.ts:done", "lint"]);
    act(() => controller.removeToken("first"));
    expect(tokenTexts(view.container)).toEqual(["lint"]);
    act(() => controller.undo());
    expect(onChange).toHaveBeenLastCalledWith(expect.any(Array), { reason: "undo", removed: [] });
    expect(tokenTexts(view.container)).toEqual(["x.ts:done", "lint"]);
    // Undo puts the caret back after the first token, and an add goes to the caret.
    act(() => controller.add("tag"));
    expect(tokenTexts(view.container)).toEqual(["x.ts:done", "tag", "lint"]);
    act(() => controller.clear());
    expect(tokenTexts(view.container)).toEqual([]);
    expect(onChange).toHaveBeenLastCalledWith([], expect.objectContaining({ reason: "clear" }));
    act(() => controller.focus());
    expect(document.activeElement).toBe(view.container.querySelector('[data-part="input-editor"]'));
    expect(controller.inputValue()).toBe("");
  });

  it("refuses edits while disabled or read-only", () => {
    const controller = createTokenInputController();
    const onChange = vi.fn();
    const view = render(<Prompt controller={controller} onChange={onChange} disabled defaultValue={[{ id: "t", type: "x", value: "t", label: "t" }]} />);
    const root = view.container.querySelector('[data-slot="token-input"]') as HTMLElement;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(view.container.querySelector('[data-part="input-editor"]')?.getAttribute("contenteditable")).toBe("false");
    click(view.container.querySelector('[aria-label="Remove t"]') as HTMLElement);
    view.rerender(<Prompt controller={controller} onChange={onChange} readOnly defaultValue={[]} />);
    expect(root.getAttribute("aria-readonly")).toBe("true");
    act(() => controller.add("nope"));
    expect(onChange).not.toHaveBeenCalled();
    expect(tokenTexts(view.container)).toEqual(["t"]);
  });

  it("shows a controlled value until the owner takes a change, and undo reports to the owner", () => {
    const controller = createTokenInputController();
    const onChange = vi.fn();
    const view = render(<Prompt controller={controller} value={[{ id: "c", type: "x", value: "c", label: "c" }]} onChange={onChange} />);
    act(() => controller.add("d"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(tokenTexts(view.container)).toEqual(["c"]);
    act(() => controller.undo());
    expect(onChange).toHaveBeenLastCalledWith([{ id: "c", type: "x", value: "c", label: "c" }], { reason: "undo", removed: [expect.objectContaining({ label: "d" })] });
  });
});

describe("token text codecs", () => {
  it("splits text into tokens and joins them back", () => {
    const tokens = fromText("a, b,,c");
    expect(tokens.map((t) => (typeof t === "string" ? t : t.label))).toEqual(["a", "b", "c"]);
    expect(toText(tokens, ", ")).toBe("a, b, c");
    expect(toLabel(["Hi ", { type: "t", value: "x", label: "X" }])).toBe("Hi X");
    expect(toLabel("plain")).toBe("plain");
  });

  it("parses and formats through a codec", () => {
    const codec = {
      parse: (text: string) =>
        text.split(" ").map((word) => (word.startsWith("@") ? { type: "mention", value: word.slice(1), label: word.slice(1) } : `${word} `)),
      format: (token: { readonly label: string }) => `@${token.label}`,
    };
    const parsed = fromText("hi @ana", codec as never);
    expect(parsed[0]).toBe("hi ");
    expect(parsed[1]).toEqual(expect.objectContaining({ type: "mention", label: "ana", id: expect.any(String) }));
    expect(toText(parsed, codec as never)).toBe("hi @ana");
  });
});
