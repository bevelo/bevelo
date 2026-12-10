import { describe, expect, it } from "vite-plus/test";
import { createTriggerFieldEditor } from "../src/trigger-session";
import type { TriggerEditorChange } from "../src/trigger-session";

describe("trigger field editor", () => {
  it("emits input edits after bubbling to window", async () => {
    const input = document.createElement("input");
    document.body.append(input);
    const editor = createTriggerFieldEditor(input);
    const seen: string[] = [];
    const unsubscribe = editor.subscribe((change) => {
      if (change.type === "input") seen.push(change.inserted);
    });

    for (const ch of ["a", "b", "c"]) {
      input.value += ch;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await Promise.resolve();
    expect(seen).toEqual(["a", "b", "c"]);
    unsubscribe();
    input.remove();
  });

  it("reports deletion ranges and user edits", async () => {
    const input = document.createElement("input");
    input.value = "abc";
    input.setSelectionRange(3, 3);
    document.body.append(input);
    const editor = createTriggerFieldEditor(input);
    const seen: TriggerEditorChange[] = [];
    const unsubscribe = editor.subscribe((change) => seen.push(change));

    input.dispatchEvent(new Event("focus"));
    seen.length = 0;
    input.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, data: null }));
    input.value = "ac";
    input.setSelectionRange(2, 2);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await Promise.resolve();

    expect(seen).toEqual([
      { type: "input", range: { start: 1, end: 2 }, inserted: "", user: false },
      { type: "selection" },
    ]);
    unsubscribe();
    input.remove();
  });

  it("reports selection changes and composition state", () => {
    const input = document.createElement("input");
    input.value = "abc";
    document.body.append(input);
    input.focus();
    input.setSelectionRange(1, 1);
    const editor = createTriggerFieldEditor(input);
    const seen: TriggerEditorChange[] = [];
    const unsubscribe = editor.subscribe((change) => seen.push(change));

    input.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    expect(editor.composing()).toBe(true);
    input.dispatchEvent(new Event("compositionend", { bubbles: true }));
    expect(editor.composing()).toBe(false);

    input.setSelectionRange(2, 2);
    document.dispatchEvent(new Event("selectionchange"));
    expect(seen).toEqual([{ type: "selection" }]);
    expect(editor.caret()).toBe(2);
    unsubscribe();
    input.remove();
  });

  it("replaces text as one range write and leaves the caret after it", () => {
    const input = document.createElement("input");
    input.value = "hello @ad";
    input.setSelectionRange(9, 9);
    document.body.append(input);
    const editor = createTriggerFieldEditor(input);

    editor.replace({ start: 6, end: 9 }, "@ada");
    expect(input.value).toBe("hello @ada");
    expect(input.selectionStart).toBe(10);
    input.remove();
  });
});
