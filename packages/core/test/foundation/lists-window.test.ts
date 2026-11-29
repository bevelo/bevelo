import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_OVERSCAN,
  indexAtOffset,
  listWindow,
  offsetOfIndex,
  scrollToIndex,
} from "../../src/foundation/lists/windowing";
import { STICKING, STICK_THRESHOLD, atEnd, stickToBottom } from "../../src/foundation/lists/stick-to-bottom";
import {
  IDLE_INLINE_EDIT,
  editingId,
  inlineEditInputKeydown,
  inlineEditKeydown,
  inlineEditStep,
} from "../../src/foundation/lists/inline-edit";

const fixed = { count: 10, size: 30 } as const;

describe("listWindow", () => {
  it("renders the rows in view plus the overscan on each side", () => {
    expect(listWindow({ ...fixed, scroll: 0, viewport: 100 })).toEqual({
      start: 0,
      end: 5,
      offset: 0,
      total: 300,
    });
    expect(listWindow({ ...fixed, scroll: 60, viewport: 100 })).toEqual({
      start: 1,
      end: 7,
      offset: 30,
      total: 300,
    });
  });

  it("respects an overscan of none and one larger than the list", () => {
    expect(listWindow({ ...fixed, scroll: 0, viewport: 100, overscan: 0 })).toEqual({
      start: 0,
      end: 4,
      offset: 0,
      total: 300,
    });
    expect(listWindow({ count: 3, size: 30, scroll: 0, viewport: 1000, overscan: 50 })).toEqual({
      start: 0,
      end: 3,
      offset: 0,
      total: 90,
    });
  });

  it("adds no rows for an overscan it cannot read", () => {
    expect(listWindow({ ...fixed, scroll: 12, viewport: 100, overscan: Number.NaN }).end).toBe(4);
    expect(listWindow({ ...fixed, scroll: 12, viewport: 100, overscan: -4 }).end).toBe(4);
  });

  it("holds one row before the element has a box", () => {
    expect(listWindow({ ...fixed, scroll: 0, viewport: 0, overscan: 0 })).toEqual({
      start: 0,
      end: 1,
      offset: 0,
      total: 300,
    });
  });

  it("reads per-index sizes", () => {
    const input = { count: 4, size: (index: number) => [100, 50, 50, 200][index] ?? 0, viewport: 100 };
    expect(listWindow({ ...input, scroll: 0, overscan: 0 })).toEqual({
      start: 0,
      end: 1,
      offset: 0,
      total: 400,
    });
    expect(listWindow({ ...input, scroll: 100, viewport: 50 })).toEqual({
      start: 0,
      end: 3,
      offset: 0,
      total: 400,
    });
  });

  it("clamps a scroll past the end rather than rendering nothing", () => {
    expect(listWindow({ ...fixed, scroll: 9999, viewport: 100 })).toEqual({
      start: 5,
      end: 10,
      offset: 150,
      total: 300,
    });
  });

  it("reads a broken count as no rows", () => {
    const empty = { start: 0, end: 0, offset: 0, total: 0 };
    expect(listWindow({ count: 0, size: 30, scroll: 0, viewport: 100 })).toEqual(empty);
    expect(listWindow({ count: -3, size: 30, scroll: 0, viewport: 100 })).toEqual(empty);
    expect(listWindow({ count: Number.NaN, size: 30, scroll: 0, viewport: 100 })).toEqual(empty);
  });

  it("reads a fractional count as whole rows", () => {
    expect(listWindow({ count: 3.9, size: 30, scroll: 0, viewport: 100 }).total).toBe(90);
  });

  it("reads a broken size as a row with no height", () => {
    const window = listWindow({ count: 3, size: Number.NaN, scroll: 0, viewport: 100 });
    expect(window.total).toBe(0);
    expect(window.start).toBe(1);
    expect(window.end).toBe(3);
    expect(listWindow({ count: 2, size: -40, scroll: 0, viewport: 100 }).total).toBe(0);
  });

  it("reads a broken viewport as no viewport", () => {
    // One row in view, plus the default overscan below it.
    expect(listWindow({ ...fixed, scroll: 0, viewport: Number.NaN }).end).toBe(2);
    expect(listWindow({ ...fixed, scroll: 0, viewport: -50 }).end).toBe(2);
  });

  it("defaults the overscan", () => {
    expect(DEFAULT_OVERSCAN).toBe(1);
  });
});

describe("offsetOfIndex", () => {
  it("sums the rows before an index", () => {
    expect(offsetOfIndex({ ...fixed, scroll: 0, viewport: 100 }, 0)).toBe(0);
    expect(offsetOfIndex({ ...fixed, scroll: 0, viewport: 100 }, 3)).toBe(90);
  });

  it("clamps an index into the data", () => {
    expect(offsetOfIndex({ ...fixed, scroll: 0, viewport: 100 }, 999)).toBe(270);
    expect(offsetOfIndex({ ...fixed, scroll: 0, viewport: 100 }, -4)).toBe(0);
    expect(offsetOfIndex({ ...fixed, scroll: 0, viewport: 100 }, 2.9)).toBe(60);
    expect(offsetOfIndex({ count: 0, size: 30, scroll: 0, viewport: 100 }, 0)).toBe(0);
  });
});

describe("indexAtOffset", () => {
  it("finds the row under a pixel position", () => {
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 0)).toBe(0);
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 29)).toBe(0);
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 30)).toBe(1);
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 60)).toBe(2);
  });

  it("clamps a position outside the list", () => {
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 9999)).toBe(9);
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, -10)).toBe(0);
    expect(indexAtOffset({ ...fixed, scroll: 0, viewport: 100 }, 300)).toBe(9);
    expect(indexAtOffset({ count: 0, size: 30, scroll: 0, viewport: 100 }, 10)).toBe(0);
  });
});

describe("scrollToIndex", () => {
  const input = { ...fixed, viewport: 100 } as const;

  it("does not move when the row is already in view", () => {
    expect(scrollToIndex({ ...input, scroll: 0 }, 2)).toBe(0);
    expect(scrollToIndex({ ...input, scroll: 200 }, 9)).toBe(200);
  });

  it("scrolls the least it can to show a row below, or back up to one above", () => {
    expect(scrollToIndex({ ...input, scroll: 0 }, 5)).toBe(80);
    expect(scrollToIndex({ ...input, scroll: 200 }, 2)).toBe(60);
  });

  it("puts the row at the top, the bottom or the middle when asked", () => {
    expect(scrollToIndex({ ...input, scroll: 0 }, 2, "start")).toBe(60);
    expect(scrollToIndex({ ...input, scroll: 0 }, 2, "end")).toBe(0);
    expect(scrollToIndex({ ...input, scroll: 0 }, 2, "center")).toBe(25);
  });

  it("clamps to the scrollable range", () => {
    expect(scrollToIndex({ ...input, scroll: 0 }, 9, "start")).toBe(200);
    expect(scrollToIndex({ ...input, scroll: 0 }, 0, "start")).toBe(0);
    expect(scrollToIndex({ ...input, scroll: 200 }, 2, "start")).toBe(60);
  });

  it("clamps a broken index into the data", () => {
    expect(scrollToIndex({ ...input, scroll: 0 }, 999, "start")).toBe(200);
    expect(scrollToIndex({ ...input, scroll: 0 }, -2, "start")).toBe(0);
    expect(scrollToIndex({ count: 0, size: 30, scroll: 0, viewport: 100 }, 2)).toBe(0);
  });

  it("answers zero when the whole list fits", () => {
    expect(scrollToIndex({ ...fixed, viewport: 400, scroll: 0 }, 5)).toBe(0);
  });
});

describe("atEnd", () => {
  it("counts the threshold and anything closer as the end", () => {
    expect(atEnd(0)).toBe(true);
    expect(atEnd(STICK_THRESHOLD)).toBe(true);
    expect(atEnd(STICK_THRESHOLD + 1)).toBe(false);
    expect(atEnd(-40)).toBe(true);
    expect(atEnd(10, 5)).toBe(false);
    expect(atEnd(10, -5)).toBe(false);
  });

  it("does not trust a distance it cannot read, and falls back for a broken threshold", () => {
    expect(atEnd(Number.NaN)).toBe(false);
    expect(atEnd(Number.POSITIVE_INFINITY)).toBe(false);
    expect(atEnd(Number.NaN, Number.NaN)).toBe(false);
    expect(atEnd(10, Number.NaN)).toBe(true);
  });
});

describe("stickToBottom", () => {
  it("keeps following while at the end, and clears a stale unseen mark", () => {
    expect(stickToBottom({ state: STICKING, distance: 4 })).toEqual({
      following: true,
      atBottom: true,
      unseen: false,
    });
  });

  it("keeps following when content grew under a scroll that could not keep up", () => {
    expect(stickToBottom({ state: STICKING, distance: 120, grew: true })).toEqual({
      following: true,
      atBottom: false,
      unseen: false,
    });
  });

  it("stops following the moment the reader scrolls up, away from the end", () => {
    expect(stickToBottom({ state: STICKING, distance: 120, scrolledUp: true })).toEqual({
      following: false,
      atBottom: false,
      unseen: false,
    });
  });

  it("does not stop following for a gesture that stayed at the end", () => {
    expect(stickToBottom({ state: STICKING, distance: 4, scrolledUp: true }).following).toBe(true);
  });

  it("marks content unseen when it arrives while the reader is reading", () => {
    const reading = { following: false, atBottom: false, unseen: false };
    expect(stickToBottom({ state: reading, distance: 400, grew: true }).unseen).toBe(true);
    expect(stickToBottom({ state: reading, distance: 400 }).unseen).toBe(false);
  });

  it("clears unseen only by arriving at the end", () => {
    const unseen = { following: false, atBottom: false, unseen: true };
    expect(stickToBottom({ state: unseen, distance: 500 }).unseen).toBe(true);
    expect(stickToBottom({ state: unseen, distance: 0 })).toEqual({
      following: true,
      atBottom: true,
      unseen: false,
    });
  });

  it("returns the same value when nothing moved, so a frame does not re-render", () => {
    const state = { following: true, atBottom: true, unseen: false };
    expect(stickToBottom({ state, distance: 2 })).toBe(state);
    const reading = { following: false, atBottom: false, unseen: false };
    expect(stickToBottom({ state: reading, distance: 400 })).toBe(reading);
  });

  it("honours a threshold the caller passes", () => {
    expect(stickToBottom({ state: STICKING, distance: 200, threshold: 240 }).atBottom).toBe(true);
  });
});

describe("inlineEditStep", () => {
  const start = inlineEditStep(IDLE_INLINE_EDIT, {
    kind: "start",
    id: "row-1",
    value: "Old",
  });

  it("starts idle and edits the value it was given", () => {
    expect(start.phase).toEqual({
      kind: "editing",
      id: "row-1",
      draft: "Old",
      initial: "Old",
      reason: "imperative",
      typed: false,
      saving: null,
      rejected: false,
    });
    expect(start.intent).toBeUndefined();
    expect(editingId(start.phase)).toBe("row-1");
  });

  it("starts with a typed character, which replaces the text instead of selecting it", () => {
    const typed = inlineEditStep(IDLE_INLINE_EDIT, {
      kind: "start",
      id: "row-1",
      value: "Old",
      reason: "type",
      text: "N",
    });
    expect(typed.phase.kind === "editing" && typed.phase.draft).toBe("N");
    expect(typed.phase.kind === "editing" && typed.phase.typed).toBe(true);
  });

  it("ignores a second start while something is being edited", () => {
    const again = inlineEditStep(start.phase, { kind: "start", id: "row-2", value: "Other" });
    expect(again.phase).toBe(start.phase);
    expect(again.intent).toBeUndefined();
  });

  it("changes the draft only when the text changed", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    expect(changed.phase.kind === "editing" && changed.phase.draft).toBe("New");
    expect(inlineEditStep(changed.phase, { kind: "change", text: "New" }).phase).toBe(changed.phase);
    expect(inlineEditStep(IDLE_INLINE_EDIT, { kind: "change", text: "New" }).phase).toBe(
      IDLE_INLINE_EDIT,
    );
  });

  it("closes without a request when the text did not change", () => {
    const unchanged = inlineEditStep(start.phase, { kind: "save" });
    expect(unchanged.phase).toBe(IDLE_INLINE_EDIT);
    expect(unchanged.intent).toEqual({ kind: "close", id: "row-1", reason: "imperative" });
  });

  it("asks the host to save a changed value and stays editing until it answers", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    const saving = inlineEditStep(changed.phase, { kind: "save", reason: "enter-key" });
    expect(saving.phase.kind === "editing" && saving.phase.saving).toBe("enter-key");
    expect(saving.intent).toEqual({ kind: "save", id: "row-1", text: "New", reason: "enter-key" });
  });

  it("freezes the draft and ignores another save while the first one is pending", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    const saving = inlineEditStep(changed.phase, { kind: "save", reason: "enter-key" });
    expect(inlineEditStep(saving.phase, { kind: "change", text: "Newer" }).phase).toBe(saving.phase);
    const again = inlineEditStep(saving.phase, { kind: "save", reason: "enter-key" });
    expect(again.phase).toBe(saving.phase);
    expect(again.intent).toBeUndefined();
  });

  it("closes once the host accepts, and stays open with a mark when it refuses", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    expect(inlineEditStep(changed.phase, { kind: "settle", accepted: false }).phase).toBe(changed.phase);
    const saving = inlineEditStep(changed.phase, { kind: "save", reason: "enter-key" });
    const rejected = inlineEditStep(saving.phase, { kind: "settle", accepted: false });
    expect(rejected.phase.kind === "editing" && rejected.phase.rejected).toBe(true);
    expect(rejected.phase.kind === "editing" && rejected.phase.saving).toBeNull();
    expect(rejected.intent).toBeUndefined();
    const retry = inlineEditStep(rejected.phase, { kind: "save", reason: "enter-key" });
    const accepted = inlineEditStep(retry.phase, { kind: "settle", accepted: true });
    expect(accepted.phase).toBe(IDLE_INLINE_EDIT);
    expect(accepted.intent).toEqual({ kind: "close", id: "row-1", reason: "enter-key" });
  });

  it("clears the refusal mark when the reader types again", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    const saving = inlineEditStep(changed.phase, { kind: "save", reason: "enter-key" });
    const rejected = inlineEditStep(saving.phase, { kind: "settle", accepted: false });
    const again = inlineEditStep(rejected.phase, { kind: "change", text: "Newer" });
    expect(again.phase.kind === "editing" && again.phase.rejected).toBe(false);
  });

  it("cancels without saving, asking for the close", () => {
    const changed = inlineEditStep(start.phase, { kind: "change", text: "New" });
    const cancelled = inlineEditStep(changed.phase, { kind: "cancel" });
    expect(cancelled.phase).toBe(IDLE_INLINE_EDIT);
    expect(cancelled.intent).toEqual({ kind: "close", id: "row-1", reason: "escape-key" });
    expect(inlineEditStep(IDLE_INLINE_EDIT, { kind: "cancel" }).phase).toBe(IDLE_INLINE_EDIT);
  });

  it("ignores save and settle while idle", () => {
    expect(inlineEditStep(IDLE_INLINE_EDIT, { kind: "save" }).phase).toBe(IDLE_INLINE_EDIT);
    expect(inlineEditStep(IDLE_INLINE_EDIT, { kind: "settle", accepted: true }).phase).toBe(
      IDLE_INLINE_EDIT,
    );
  });
});

describe("inlineEditKeydown", () => {
  it("starts on Enter and F2 with the text the row shows", () => {
    expect(inlineEditKeydown({ key: "Enter" }, "row", "Old")).toEqual({
      kind: "start",
      id: "row",
      value: "Old",
      reason: "edit-key",
    });
    expect(inlineEditKeydown({ key: "F2" }, "row", "Old")?.kind).toBe("start");
  });

  it("starts on a printable character, with that character", () => {
    expect(inlineEditKeydown({ key: "N" }, "row", "Old")).toEqual({
      kind: "start",
      id: "row",
      value: "Old",
      reason: "type",
      text: "N",
    });
  });

  it("leaves Space, shortcuts and named keys alone", () => {
    expect(inlineEditKeydown({ key: " " }, "row", "Old")).toBeUndefined();
    expect(inlineEditKeydown({ key: "a", ctrlKey: true }, "row", "Old")).toBeUndefined();
    expect(inlineEditKeydown({ key: "a", metaKey: true }, "row", "Old")).toBeUndefined();
    expect(inlineEditKeydown({ key: "a", altKey: true }, "row", "Old")).toBeUndefined();
    expect(inlineEditKeydown({ key: "ArrowDown" }, "row", "Old")).toBeUndefined();
  });
});

describe("inlineEditInputKeydown", () => {
  it("saves on Enter and Tab, cancels on Escape", () => {
    expect(inlineEditInputKeydown({ key: "Enter" })).toEqual({
      kind: "save",
      reason: "enter-key",
    });
    expect(inlineEditInputKeydown({ key: "Tab" })).toEqual({ kind: "save", reason: "tab-key" });
    expect(inlineEditInputKeydown({ key: "Escape" })).toEqual({ kind: "cancel" });
  });

  it("leaves every other key to the input", () => {
    expect(inlineEditInputKeydown({ key: "a" })).toBeUndefined();
    expect(inlineEditInputKeydown({ key: "ArrowLeft" })).toBeUndefined();
  });
});
