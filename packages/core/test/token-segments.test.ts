// The composed token input's segment value: codec, edits, keys and the store.

import { describe, expect, it, vi } from "vite-plus/test";
import { createTokenSegments } from "../src/bindings/token-segments";
import type { TokenSegmentsProps } from "../src/bindings/token-segments";
import {
  insertSegment,
  removeSegmentToken,
  segmentKeyAction,
  segmentsFromText,
  segmentsToText,
  withSegmentIds,
} from "../src/primitives/token-segments-logic";
import type { TokenSegmentCodec, TokenSegments } from "../src/primitives/token-segments-logic";

const file = { type: "file", value: "a.ts", label: "a.ts" };
const mention: TokenSegmentCodec = {
  format: (token) => `<@${token.value}>`,
  parse: (text) =>
    text.split(/(<@\w+>)/).map((part) => {
      const id = /^<@(\w+)>$/.exec(part)?.[1];
      return id === undefined ? part : { type: "mention", value: id, label: `@${id}` };
    }),
};

describe("token segment helpers", () => {
  it("round-trips text through a codec and gives tokens unique ids", () => {
    const value = segmentsFromText("Ping <@ana> and <@ana>", mention);
    expect(value).toEqual([
      "Ping ",
      { type: "mention", value: "ana", label: "@ana", id: "mention-ana" },
      " and ",
      { type: "mention", value: "ana", label: "@ana", id: "mention-ana-2" },
    ]);
    expect(segmentsToText(value, mention)).toBe("Ping <@ana> and <@ana>");
    expect(segmentsToText(value)).toBe("Ping @ana and @ana");
    expect(withSegmentIds(value)).toBe(value);
  });

  it("inserts at the caret, splitting the editor's text around the token", () => {
    const insertion = insertSegment(["Hi "], file, "caret", { value: "see now", selectionStart: 4, selectionEnd: 4 });
    expect(insertion.value).toEqual(["Hi see ", { ...file, id: "file-a.ts" }]);
    expect(insertion.draft).toBe("now");
    expect(insertSegment(["x"], file, "start").value[0]).toMatchObject({ type: "file" });
  });

  it("joins the text around a removed token", () => {
    expect(removeSegmentToken(["a ", { ...file, id: "f" }, " b"], "f")).toEqual(["a  b"]);
  });

  it("maps keys: Enter submits, Backspace at the start removes the last token, Mod+Z undoes in an empty editor", () => {
    const value: TokenSegments = ["x", { ...file, id: "f" }];
    const empty = { value: "", selectionStart: 0, selectionEnd: 0 };
    const state = { editable: true, canUndo: true };
    expect(segmentKeyAction({ key: "Enter" }, empty, value, state)).toEqual({ type: "submit" });
    expect(segmentKeyAction({ key: "Enter", shiftKey: true }, empty, value, state)).toBeUndefined();
    expect(segmentKeyAction({ key: "Backspace" }, empty, value, state)).toEqual({ type: "remove", id: "f" });
    expect(segmentKeyAction({ key: "Backspace" }, { value: "ab", selectionStart: 1, selectionEnd: 1 }, value, state)).toBeUndefined();
    expect(segmentKeyAction({ key: "z", metaKey: true }, empty, value, state)).toEqual({ type: "undo" });
    expect(segmentKeyAction({ key: "Backspace" }, empty, value, { editable: false, canUndo: true })).toBeUndefined();
  });
});

describe("createTokenSegments", () => {
  function setup(props: TokenSegmentsProps = {}, defaultValue: TokenSegments = []) {
    const onChange = vi.fn();
    const current: { -readonly [K in keyof TokenSegmentsProps]: TokenSegmentsProps[K] } = { onChange, ...props };
    const editor = { value: "", selectionStart: 0 as number | null, selectionEnd: 0 as number | null };
    const store = createTokenSegments({ defaultValue, read: () => current, editor: () => editor });
    return { store, onChange, current, editor };
  }

  it("keeps an uncontrolled value, reports reasons and removed tokens, and undoes", () => {
    const { store, onChange } = setup({}, ["Hi "]);
    store.insert(file, { at: "end" });
    expect(store.value()).toEqual(["Hi ", { ...file, id: "file-a.ts" }]);
    expect(onChange).toHaveBeenLastCalledWith(store.value(), { reason: "insert", removed: [] });
    store.updateToken("file-a.ts", { label: "A" });
    expect(onChange.mock.lastCall?.[1]).toEqual({ reason: "update", removed: [] });
    store.removeToken("file-a.ts");
    expect(onChange.mock.lastCall?.[1].removed).toEqual([{ ...file, id: "file-a.ts", label: "A" }]);
    store.undo();
    expect(store.value()).toEqual(["Hi ", { ...file, id: "file-a.ts", label: "A" }]);
    expect(onChange.mock.lastCall?.[1].reason).toBe("undo");
    store.undo();
    expect(store.value()).toEqual(["Hi "]);
  });

  it("leaves a controlled value to the host and refuses edits while read-only", () => {
    const { store, onChange, current } = setup({ value: ["kept"] });
    store.insert("more", { at: "end" });
    expect(store.value()).toEqual(["kept"]);
    expect(onChange).toHaveBeenLastCalledWith(["keptmore"], { reason: "insert", removed: [] });
    current.readOnly = true;
    store.clear();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("inserts at the editor's caret and submits the editor's text with the value", () => {
    const { store, editor } = setup();
    editor.value = "open later";
    editor.selectionStart = editor.selectionEnd = 5;
    store.insert(file);
    expect(store.value()).toEqual(["open ", { ...file, id: "file-a.ts" }]);
    expect(editor.value).toBe("later");
    expect(store.submitValue()).toEqual(["open ", { ...file, id: "file-a.ts" }, "later"]);
    expect(store.label()).toBe("open a.tslater");
  });

  it("marks a token pending until its promise settles", async () => {
    const { store } = setup();
    let finish!: () => void;
    store.insert(file, { resolve: new Promise<void>((done) => (finish = done)) });
    expect(store.value()[0]).toMatchObject({ status: "pending" });
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.value()[0]).toMatchObject({ status: undefined });
  });
});
