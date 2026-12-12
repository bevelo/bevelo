// @vitest-environment jsdom
// The text editor, over the memory document and a real jsdom textarea the test creates as the host would.
//
// jsdom has no layout, so a textarea's scrollHeight is 0. Tests that depend on the fitted height stub it,
// as a real textarea of that content would report it. The assertions pin what the editor promises a host:
// where the textarea sits, what a commit writes and when, when an edit ends, and that a remote change
// during an edit is kept rather than overwritten.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createTextEditor } from "../src/text-edit";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { TEXT_FONT_FAMILY, TEXT_FONT_SIZE, TEXT_LINE_HEIGHT } from "../src/draw";
import type { Rect } from "../src/surface";
import type { Camera } from "../src/types";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** A box literal, for readability in expectations. */
function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/** A text element with its box and an empty text field. */
function textElement(bounds: Rect = box(10, 10, 100, 40)): MemoryElement {
  return { id: "t", order: "t", bounds, kind: "text", text: "" };
}

/** The camera used by most tests: scale 2, origin at (10, 20) in CSS pixels. */
const CAMERA: Camera = { scale: 2, offset: { x: 10, y: 20 } };

/** Resolves once the next animation frame (or the timer that stands in for it) has run. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 40));
}

/**
 * An editor over one element, with the textarea the host would have.
 *
 * `attached` places the textarea in the document, so focus and blur behave as in a browser. The
 * textarea is created here, outside the editor, because the editor takes it from its host.
 */
function setup(options: { readonly attached?: boolean; readonly bounds?: Rect; readonly styleOf?: (e: MemoryElement) => { colour: string; background: string | null } } = {}) {
  const textarea = window.document.createElement("textarea");
  if (options.attached !== false) {
    const container = window.document.createElement("div");
    container.style.position = "relative";
    container.appendChild(textarea);
    window.document.body.appendChild(container);
  }
  const store = memoryDocument<MemoryElement>({ elements: [textElement(options.bounds)] });
  const onEnd = vi.fn();
  const editor = createTextEditor<MemoryElement>({
    document: store,
    textarea,
    onEnd,
    ...(options.styleOf === undefined ? {} : { styleOf: options.styleOf }),
  });
  /** Stubs the scroll height the editor reads at commit. */
  const fit = (height: number): void => {
    Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: height });
  };
  return { editor, store, textarea, onEnd, fit };
}

/** A keydown on the textarea, as a browser would send it. */
function keydown(textarea: HTMLTextAreaElement, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  textarea.dispatchEvent(event);
  return event;
}

describe("canvas: text editor, placement", () => {
  it("places the textarea over the element's box, scaled, with the painted font and line height", () => {
    const { editor, textarea } = setup();
    expect(editor.begin("t", CAMERA)).toBe(true);
    // left = x·scale + offset.x = 10·2 + 10; top = y·scale + offset.y = 10·2 + 20.
    expect(textarea.style.left).toBe("30px");
    expect(textarea.style.top).toBe("40px");
    expect(textarea.style.width).toBe("200px");
    expect(textarea.style.minHeight).toBe("80px");
    expect(textarea.style.fontSize).toBe(`${TEXT_FONT_SIZE * 2}px`);
    expect(textarea.style.lineHeight).toBe(String(TEXT_LINE_HEIGHT));
    expect(textarea.style.fontFamily).toContain("system-ui");
    expect(TEXT_FONT_FAMILY).toContain("system-ui");
    expect(textarea.style.display).toBe("block");
  });

  it("sets the textarea's chrome to zero, so it paints the text and nothing around it", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    expect(textarea.style.padding).toBe("0px");
    expect(textarea.style.border).toBe("0px");
    expect(textarea.style.margin).toBe("0px");
    expect(textarea.style.boxSizing).toBe("border-box");
    expect(textarea.style.whiteSpace).toBe("pre-wrap");
    expect(textarea.style.overflow).toBe("hidden");
    expect(textarea.style.resize).toBe("none");
    // The painting rule, so a long word wraps the same way in the editor and on the canvas:
    // `layoutText` breaks at spaces only, and the platform default would break the word.
    expect(textarea.style.overflowWrap).toBe("normal");
    expect(textarea.style.wordBreak).toBe("normal");
  });

  it("takes its colours from styleOf, and a null background as transparent", () => {
    const { editor, textarea } = setup({ styleOf: () => ({ colour: "#123", background: null }) });
    editor.begin("t", CAMERA);
    expect(textarea.style.color).toBe("rgb(17, 34, 51)");
    expect(textarea.style.backgroundColor).toBe("transparent");
  });

  it("places again on reposition, from the camera it is given", () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    editor.reposition({ scale: 1, offset: { x: 0, y: 0 } });
    expect(textarea.style.left).toBe("10px");
    expect(textarea.style.width).toBe("100px");
  });

  it("does nothing on reposition while idle", () => {
    const { editor, textarea } = setup();
    editor.reposition(CAMERA);
    expect(textarea.style.display).toBe("none");
    expect(textarea.style.left).toBe("");
  });

  it("refuses an id that does not resolve, and a camera scale that is not finite and positive, touching nothing", () => {
    const { editor, textarea } = setup();
    expect(editor.begin("missing", CAMERA)).toBe(false);
    expect(editor.begin("t", { scale: 0, offset: { x: 0, y: 0 } })).toBe(false);
    expect(editor.begin("t", { scale: Number.NaN, offset: { x: 0, y: 0 } })).toBe(false);
    expect(editor.begin("t", { scale: Number.POSITIVE_INFINITY, offset: { x: 0, y: 0 } })).toBe(false);
    expect(editor.editing()).toBeUndefined();
    expect(textarea.style.display).toBe("none");
    expect(textarea.style.left).toBe("");
  });

  it("opens with the element's stored text in the textarea", () => {
    const store = memoryDocument<MemoryElement>({ elements: [{ ...textElement(), text: "old" }] });
    const textarea = window.document.createElement("textarea");
    const editor = createTextEditor<MemoryElement>({ document: store, textarea, onEnd: () => {} });
    editor.begin("t", CAMERA);
    expect(textarea.value).toBe("old");
  });

  it("focuses and selects the textarea on the next frame, not in the same call that opened it", async () => {
    const { editor, textarea } = setup();
    editor.begin("t", CAMERA);
    expect(window.document.activeElement).not.toBe(textarea);
    await nextFrame();
    expect(window.document.activeElement).toBe(textarea);
  });

  it("keeps the caret of a host that focused the textarea itself, so the key that began the edit is not replaced", async () => {
    const { editor, textarea, store } = setup();
    store.set("t", "text", "old");
    editor.begin("t", CAMERA);
    textarea.focus();
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
    await nextFrame();
    expect(window.document.activeElement).toBe(textarea);
    expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([end, end]);
  });
});

describe("canvas: text editor, commit", () => {
  it("writes the text to the field and the height the text needs, in world units", () => {
    const { editor, store, textarea, fit } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "hello";
    // A scroll height of 100 device pixels at scale 2 is 50 world units, above the minimum of 32.
    fit(100);
    editor.commit();
    expect(store.get("t")?.text).toBe("hello");
    expect(store.get("t")?.bounds).toEqual(box(10, 10, 100, 50));
  });

  it("keeps x, y and width, and writes only the height", () => {
    const { editor, store, textarea, fit } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "a";
    fit(100);
    editor.commit();
    const bounds = store.get("t")?.bounds;
    expect([bounds?.x, bounds?.y, bounds?.width]).toEqual([10, 10, 100]);
  });

  it("grows the box when a line break makes the text taller", () => {
    const { editor, store, textarea, fit } = setup({ bounds: box(10, 10, 100, 40) });
    editor.begin("t", CAMERA);
    textarea.value = "one";
    fit(40);
    editor.commit();
    expect(store.get("t")?.bounds.height).toBe(32);
    editor.begin("t", CAMERA);
    textarea.value = "one\ntwo\nthree";
    fit(150);
    editor.commit();
    // 150 device pixels at scale 2 is 75 world units: the box is taller than it was after one line.
    expect(store.get("t")?.bounds.height).toBe(75);
    expect(store.get("t")?.text).toBe("one\ntwo\nthree");
  });

  it("never writes a zero height, even when the textarea reports none", () => {
    const { editor, store, textarea, fit } = setup({ bounds: box(10, 10, 100, 40) });
    editor.begin("t", CAMERA);
    textarea.value = "a";
    fit(0);
    editor.commit();
    expect(store.get("t")?.bounds.height).toBe(32);
  });

  it("writes nothing for a commit that changes neither the text nor the height", () => {
    const { editor, store, textarea, fit } = setup({ bounds: box(10, 10, 100, 40) });
    store.set("t", "text", "same");
    const set = vi.spyOn(store, "set");
    editor.begin("t", CAMERA);
    textarea.value = "same";
    // 80 device pixels at scale 2 is 40 world units, the height the box already has.
    fit(80);
    editor.commit();
    expect(set).not.toHaveBeenCalled();
  });

  it("deletes the element when the committed text is empty, since empty text is not persisted", () => {
    const { editor, store, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "";
    editor.commit();
    expect(store.has("t")).toBe(false);
  });

  it("reads the element's current box at commit, so a remote move is kept", () => {
    const { editor, store, textarea, fit } = setup();
    editor.begin("t", CAMERA);
    store.set("t", "bounds", box(50, 60, 100, 40));
    textarea.value = "moved";
    fit(100);
    editor.commit();
    expect(store.get("t")?.bounds).toEqual(box(50, 60, 100, 50));
  });

  it("ends with the textarea hidden and empty, and calls onEnd with the id, exactly once", () => {
    const { editor, textarea, onEnd, fit } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "x";
    fit(40);
    editor.commit();
    expect(textarea.style.display).toBe("none");
    expect(textarea.value).toBe("");
    expect(editor.editing()).toBeUndefined();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith("t");
  });

  it("does nothing while idle", () => {
    const { editor, onEnd } = setup();
    editor.commit();
    editor.cancel();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("commits Ctrl+Enter, and Cmd+Enter as well", () => {
    const { editor, store, textarea, fit } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "by key";
    fit(40);
    const event = keydown(textarea, { key: "Enter", ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(store.get("t")?.text).toBe("by key");

    editor.begin("t", CAMERA);
    textarea.value = "mac";
    keydown(textarea, { key: "Enter", metaKey: true });
    expect(store.get("t")?.text).toBe("mac");
  });

  it("leaves a plain Enter alone, so it is a newline in the text", () => {
    const { editor, store, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "line";
    const event = keydown(textarea, { key: "Enter" });
    expect(event.defaultPrevented).toBe(false);
    expect(editor.editing()).toBe("t");
    expect(store.get("t")?.text).toBe("");
  });
});

describe("canvas: text editor, cancel", () => {
  it("cancel writes no text and ends the edit", () => {
    const { editor, store, textarea, onEnd } = setup();
    store.set("t", "text", "kept");
    editor.begin("t", CAMERA);
    textarea.value = "discard me";
    editor.cancel();
    expect(store.get("t")?.text).toBe("kept");
    expect(textarea.style.display).toBe("none");
    expect(textarea.value).toBe("");
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("removes an element that has no text when its edit is cancelled, by the empty-text rule", () => {
    const { editor, store, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "typed then abandoned";
    editor.cancel();
    expect(store.has("t")).toBe(false);
  });

  it("Escape cancels, and stops the key from reaching the canvas", () => {
    const { editor, store, textarea, onEnd } = setup();
    store.set("t", "text", "kept");
    editor.begin("t", CAMERA);
    textarea.value = "escaped";
    const event = keydown(textarea, { key: "Escape" });
    expect(event.defaultPrevented).toBe(true);
    expect(store.get("t")?.text).toBe("kept");
    expect(editor.editing()).toBeUndefined();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe("canvas: text editor, blur", () => {
  it("a blur before the textarea has taken focus does not commit", () => {
    // The focus waits for the next frame, so a blur in the same tick is the one that comes first.
    const { editor, store, textarea } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "not yet";
    textarea.dispatchEvent(new Event("blur"));
    expect(editor.editing()).toBe("t");
    expect(store.get("t")?.text).toBe("");
  });

  it("a blur after focus commits, because the user left the field", async () => {
    const { editor, store, textarea, fit } = setup();
    editor.begin("t", CAMERA);
    await nextFrame();
    textarea.value = "left";
    fit(40);
    textarea.blur();
    expect(store.get("t")?.text).toBe("left");
    expect(editor.editing()).toBeUndefined();
  });
});

describe("canvas: text editor, a remote change during an edit", () => {
  it("re-places the textarea when the element moves remotely", () => {
    const { editor, store, textarea } = setup();
    editor.begin("t", CAMERA);
    store.set("t", "bounds", box(50, 60, 100, 40));
    // x 50 · 2 + 10 = 110; y 60 · 2 + 20 = 140.
    expect(textarea.style.left).toBe("110px");
    expect(textarea.style.top).toBe("140px");
  });

  it("ends silently when the element is removed remotely: nothing written, hidden, onEnd once", () => {
    const { editor, store, textarea, onEnd } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "lost";
    store.delete("t");
    expect(editor.editing()).toBeUndefined();
    expect(textarea.style.display).toBe("none");
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(store.has("t")).toBe(false);
  });
});

describe("canvas: text editor, begin over an open edit, and destroy", () => {
  it("commits the open edit with its own camera before it opens the next one", () => {
    const store = memoryDocument<MemoryElement>({ elements: [textElement(), { ...textElement(), id: "u", order: "u" }] });
    const textarea = window.document.createElement("textarea");
    const onEnd = vi.fn();
    const editor = createTextEditor<MemoryElement>({ document: store, textarea, onEnd });
    editor.begin("t", CAMERA);
    textarea.value = "first";
    editor.begin("u", CAMERA);
    expect(store.get("t")?.text).toBe("first");
    expect(onEnd).toHaveBeenCalledWith("t");
    expect(editor.editing()).toBe("u");
  });

  it("commits a pending edit, hides the textarea, and does not call onEnd", () => {
    const { editor, store, textarea, onEnd } = setup();
    editor.begin("t", CAMERA);
    textarea.value = "saved on destroy";
    editor.destroy();
    expect(store.get("t")?.text).toBe("saved on destroy");
    expect(textarea.style.display).toBe("none");
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("stops listening after destroy: a key no longer ends anything, and no edit can open", () => {
    const { editor, textarea, onEnd } = setup();
    editor.destroy();
    expect(editor.begin("t", CAMERA)).toBe(false);
    keydown(textarea, { key: "Escape" });
    expect(onEnd).not.toHaveBeenCalled();
  });
});
