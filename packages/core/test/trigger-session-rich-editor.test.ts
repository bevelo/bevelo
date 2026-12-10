import { describe, expect, it } from "vite-plus/test";
import { createTriggerSession, isTriggerSessionEditor, textFieldAdapter } from "../src/trigger-session";
import type { TriggerEditorChange, TriggerSessionEditor } from "../src/trigger-session";

function blockEditor(blocks: readonly string[]) {
  const element = document.createElement("div");
  element.contentEditable = "true";
  let lines = [...blocks];
  let caret = lines.join("\n").length;
  let composing = false;
  let replacements = 0;
  const listeners = new Set<(change: TriggerEditorChange) => void>();
  const flat = (): string => lines.join("\n");
  const editor: TriggerSessionEditor = {
    element,
    textBefore(length) {
      const offset = Math.max(0, caret - length);
      return { text: flat().slice(offset, caret), offset };
    },
    caret: () => caret,
    rectAt(offset) {
      const before = flat().slice(0, offset);
      const line = before.split("\n").length - 1;
      const column = before.length - before.lastIndexOf("\n") - 1;
      return { x: column * 7, y: line * 20, height: 20 };
    },
    replace(range, text) {
      replacements += 1;
      const next = flat().slice(0, range.start) + text + flat().slice(range.end);
      lines = next.split("\n");
      caret = range.start + text.length;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    composing: () => composing,
    submit: () => {},
    focus: () => {},
  };
  const emit = (change: TriggerEditorChange): void => {
    for (const listener of Array.from(listeners)) listener(change);
  };
  return {
    editor,
    lines: () => lines,
    caret: () => caret,
    replacements: () => replacements,
    setComposing(next: boolean) {
      composing = next;
    },
    type(inserted: string) {
      const range = { start: caret, end: caret };
      const next = flat().slice(0, caret) + inserted + flat().slice(caret);
      lines = next.split("\n");
      caret += inserted.length;
      emit({ type: "input", range, inserted, user: true });
    },
  };
}

describe("trigger session rich editor seam", () => {
  it("recognizes the complete editor contract", () => {
    const target = blockEditor([""]);
    expect(isTriggerSessionEditor(target.editor)).toBe(true);
    expect(isTriggerSessionEditor(textFieldAdapter(document.createElement("textarea")))).toBe(true);
    expect(isTriggerSessionEditor({ ...target.editor, submit: undefined })).toBe(false);
    expect(isTriggerSessionEditor(null)).toBe(false);
  });

  it("uses a block editor's offsets, replacement transaction and geometry", () => {
    const target = blockEditor(["hello", "@ad"]);
    const session = createTriggerSession({
      triggers: () => [{ char: "@", items: [{ value: "ada", label: "Ada" }] }],
      editor: () => target.editor,
      onState: () => {},
    });
    session.attach();

    expect(session.reopen()).toBe(true);
    expect(session.state()).toMatchObject({ open: true, query: "ad", anchor: 6 });
    expect(target.editor.rectAt(session.anchorOffset() ?? 0)).toEqual({ x: 0, y: 20, height: 20 });

    session.choose("ada");
    expect(target.lines()).toEqual(["hello", "@Ada "]);
    expect(target.caret()).toBe(11);
    expect(target.replacements()).toBe(1);
    session.dispose();
  });

  it("keeps composition input from opening the session", () => {
    const target = blockEditor([""]);
    const session = createTriggerSession({
      triggers: () => [{ char: "@", items: ["Ada"] }],
      editor: () => target.editor,
      onState: () => {},
    });
    session.attach();
    target.setComposing(true);
    target.type("@");
    expect(session.state().active).toBe(false);
    session.dispose();
  });
});
