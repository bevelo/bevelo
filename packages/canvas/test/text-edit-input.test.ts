// @vitest-environment jsdom
// The text editor's fitting and its keys, over the memory document and a real jsdom textarea.
//
// jsdom has no layout, so `scrollHeight` reads 0. The fitting tests give the textarea an emulated
// scroll height that follows the rule a browser keeps: a textarea never reports less than its
// min-height, and its explicit height (or its two default rows, when it has none) is the other floor.
// The emulation is not a browser. It shows the editor's arithmetic against that rule, and the browser
// gate remains the place where real layout is checked.
//
// The key tests pin that keys pressed while an input method is composing are not the editor's.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createTextEditor } from "../src/text-edit";
import type { CanvasTextEditor } from "../src/text-edit";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { TEXT_BOX } from "../src/tools/text";
import type { Rect } from "@bevelo/core";
import type { CanvasCamera } from "../src/types";

/** Pixels per line in the emulated layout. */
const LINE_PX = 20;

/** The camera every test uses: scale 2, so one world unit is two CSS pixels. */
const CAMERA: CanvasCamera = { scale: 2, offset: { x: 0, y: 0 } };

afterEach(() => {
  vi.restoreAllMocks();
  window.document.body.innerHTML = "";
});

/** A box literal, for readability in expectations. */
function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/**
 * Gives a textarea an emulated scroll height: the larger of its min-height, its explicit height (two
 * default rows when it has none), and the height of its lines.
 */
function emulateLayout(textarea: HTMLTextAreaElement): void {
  Object.defineProperty(textarea, "scrollHeight", {
    configurable: true,
    get(): number {
      const lines = textarea.value.split("\n").length * LINE_PX;
      const floor = parseFloat(textarea.style.minHeight) || 0;
      const explicit = textarea.style.height === "" ? 2 * LINE_PX : parseFloat(textarea.style.height) || 0;
      return Math.max(floor, explicit, lines);
    },
  });
}

/** An editor over one tall text element, with an emulated textarea the host would have. */
function setup(bounds: Rect = box(0, 0, 100, 200)) {
  const textarea = window.document.createElement("textarea");
  const container = window.document.createElement("div");
  container.style.position = "relative";
  container.appendChild(textarea);
  window.document.body.appendChild(container);
  emulateLayout(textarea);
  const element: MemoryElement = { id: "t", order: "t", bounds, kind: "text", text: "" };
  const store = memoryDocument<MemoryElement>({ elements: [element] });
  const editor: CanvasTextEditor = createTextEditor<MemoryElement>({
    document: store,
    textarea,
    onEnd: () => {},
  });
  return { textarea, store, editor };
}

/** Types a text into an open edit and commits it, as a user would. */
function typeAndCommit(editor: CanvasTextEditor, textarea: HTMLTextAreaElement, id: string, text: string): void {
  editor.begin(id, CAMERA);
  textarea.value = text;
  editor.commit();
}

describe("canvas: text editor fitting", () => {
  it("grows the box to the height the text needs", () => {
    const { editor, textarea, store } = setup();
    // Ten lines: 200 CSS pixels, which is 100 world units at scale 2.
    typeAndCommit(editor, textarea, "t", Array.from({ length: 10 }, () => "x").join("\n"));
    expect(store.get("t")?.bounds.height).toBe(100);
  });

  it("shrinks the box when the text shrinks, down to the text tool's minimum", () => {
    const { editor, textarea, store } = setup();
    typeAndCommit(editor, textarea, "t", Array.from({ length: 10 }, () => "x").join("\n"));
    expect(store.get("t")?.bounds.height).toBe(100);
    // One line is 10 world units; the floor is the text tool's box height, which is larger.
    typeAndCommit(editor, textarea, "t", "x");
    expect(store.get("t")?.bounds.height).toBe(TEXT_BOX.height);
  });

  it("falls back to the minimum when the textarea reports no layout at all", () => {
    const { editor, textarea, store } = setup();
    Object.defineProperty(textarea, "scrollHeight", { configurable: true, get: () => 0 });
    typeAndCommit(editor, textarea, "t", "x");
    expect(store.get("t")?.bounds.height).toBe(TEXT_BOX.height);
  });
});

describe("canvas: text editor keys", () => {
  it("does not cancel an edit on Escape while an input method is composing", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    const escape = new KeyboardEvent("keydown", { key: "Escape", isComposing: true, cancelable: true });
    textarea.dispatchEvent(escape);
    expect(editor.editing()).toBe("t");
  });

  it("does not commit an edit on Ctrl+Enter when the key is the input method's (keyCode 229)", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    const enter = new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, cancelable: true });
    Object.defineProperty(enter, "keyCode", { value: 229 });
    textarea.dispatchEvent(enter);
    expect(editor.editing()).toBe("t");
  });

  it("ignores keys between compositionstart and compositionend, and handles them after", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.dispatchEvent(new Event("compositionstart"));
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(editor.editing()).toBe("t");
    textarea.dispatchEvent(new Event("compositionend"));
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(editor.editing()).toBeUndefined();
  });

  it("still cancels on a plain Escape with no composition", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(editor.editing()).toBeUndefined();
  });
});
