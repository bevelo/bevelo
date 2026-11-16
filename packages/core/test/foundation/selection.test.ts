import { describe, expect, it } from "vite-plus/test";
import {
  idsInMarquee,
  rectContains,
  rectsTouch,
  selectionRect,
} from "../../src/foundation/selection/marquee";
import {
  invertSelection,
  rangeSelection,
  sameKeys,
  toggleAll,
  toggledSelection,
} from "../../src/foundation/selection/range";
import { reconcileSelection, selectionDiff } from "../../src/foundation/selection/reconcile";
import {
  lineRangeAt,
  tokenAt,
  tokenSpans,
  tokensInSpan,
  wordRangeAt,
} from "../../src/foundation/selection/text-range";
import type { MarqueeItem, SelectionRect } from "../../src/foundation/selection/marquee";
import type { TextToken } from "../../src/foundation/selection/text-range";

const order = ["a", "b", "c", "d", "e"];

const box = (left: number, top: number, right: number, bottom: number): SelectionRect => ({
  left,
  top,
  right,
  bottom,
});

const item = (id: string, rect: SelectionRect): MarqueeItem => ({ id, rect });

describe("rangeSelection", () => {
  it("selects from the anchor to the pivot, in either direction", () => {
    expect(rangeSelection(order, { key: "b", base: [] }, "d")).toEqual(["b", "c", "d"]);
    expect(rangeSelection(order, { key: "d", base: [] }, "b")).toEqual(["b", "c", "d"]);
  });

  it("extends from the base rather than replacing it", () => {
    expect(rangeSelection(order, { key: "c", base: ["a"] }, "e")).toEqual(["a", "c", "d", "e"]);
  });

  it("replaces the base when the range is not additive", () => {
    expect(rangeSelection(order, { key: "c", base: ["a"] }, "e", { additive: false })).toEqual([
      "c",
      "d",
      "e",
    ]);
  });

  it("shrinks when the pivot moves back towards the anchor", () => {
    const anchor = { key: "b", base: [] as string[] };
    expect(rangeSelection(order, anchor, "e")).toEqual(["b", "c", "d", "e"]);
    expect(rangeSelection(order, anchor, "c")).toEqual(["b", "c"]);
    expect(rangeSelection(order, anchor, "b")).toEqual(["b"]);
  });

  it("leaves out keys that cannot be selected", () => {
    expect(
      rangeSelection(order, { key: "a", base: [] }, "c", { selectable: (key) => key !== "b" }),
    ).toEqual(["a", "c"]);
  });

  it("names a key once when the base and the range overlap", () => {
    expect(rangeSelection(order, { key: "b", base: ["c"] }, "d")).toEqual(["c", "b", "d"]);
  });

  it("answers the base when an end of the range is not in the order", () => {
    expect(rangeSelection(order, { key: "b", base: ["a"] }, "gone")).toEqual(["a"]);
    expect(rangeSelection(order, { key: "gone", base: ["a"] }, "c")).toEqual(["a"]);
  });

  it("answers an empty selection for an empty order", () => {
    expect(rangeSelection([], { key: "a", base: [] }, "b")).toEqual([]);
  });
});

describe("toggledSelection", () => {
  it("adds a key that is not there and removes one that is", () => {
    expect(toggledSelection(["a"], "b")).toEqual(["a", "b"]);
    expect(toggledSelection(["a", "b"], "a")).toEqual(["b"]);
    expect(toggledSelection([], "a")).toEqual(["a"]);
    expect(toggledSelection(["a"], "gone")).toEqual(["a", "gone"]);
  });

  it("removes every copy of a duplicated key", () => {
    expect(toggledSelection(["a", "a", "b"], "a")).toEqual(["b"]);
  });
});

describe("toggleAll", () => {
  it("selects everything, then nothing", () => {
    expect(toggleAll([], ["a", "b"])).toEqual(["a", "b"]);
    expect(toggleAll(["a"], ["a", "b"])).toEqual(["a", "b"]);
    expect(toggleAll(["a", "b"], ["a", "b"])).toEqual([]);
  });

  it("keeps a selected key the order does not name", () => {
    expect(toggleAll(["x"], ["a"])).toEqual(["x", "a"]);
    expect(toggleAll(["a", "x"], ["a"])).toEqual(["x"]);
  });

  it("does nothing when there is nothing to select all of", () => {
    expect(toggleAll([], [])).toEqual([]);
    expect(toggleAll(["x"], [])).toEqual(["x"]);
  });

  it("counts a duplicated key in the order once", () => {
    expect(toggleAll(["a", "b"], ["a", "a", "b"])).toEqual([]);
    expect(toggleAll([], ["a", "a"])).toEqual(["a"]);
  });
});

describe("invertSelection", () => {
  it("flips what the order names", () => {
    expect(invertSelection(["a"], ["a", "b", "c"])).toEqual(["b", "c"]);
    expect(invertSelection([], ["a"])).toEqual(["a"]);
    expect(invertSelection(["a", "b"], ["a", "b"])).toEqual([]);
  });

  it("keeps a selected key the order does not name, and appends the flipped ones", () => {
    expect(invertSelection(["x"], ["a"])).toEqual(["x", "a"]);
  });

  it("counts a duplicated key in the order once", () => {
    expect(invertSelection(["a"], ["a", "a", "b"])).toEqual(["b"]);
  });

  it("flips nothing over an empty order", () => {
    expect(invertSelection(["x"], [])).toEqual(["x"]);
  });
});

describe("sameKeys", () => {
  it("compares keys and their order", () => {
    expect(sameKeys([], [])).toBe(true);
    expect(sameKeys(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameKeys(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameKeys(["a"], ["a", "b"])).toBe(false);
    expect(sameKeys(["a", "b"], ["a"])).toBe(false);
  });
});

describe("selectionRect", () => {
  it("makes the same rectangle from whichever corner the drag started", () => {
    expect(selectionRect({ x: 10, y: 10 }, { x: 0, y: 0 })).toEqual(box(0, 0, 10, 10));
    expect(selectionRect({ x: 0, y: 0 }, { x: 10, y: 10 })).toEqual(box(0, 0, 10, 10));
    expect(selectionRect({ x: 10, y: 0 }, { x: 0, y: 10 })).toEqual(box(0, 0, 10, 10));
  });

  it("makes a rectangle with no area from a drag with no distance", () => {
    expect(selectionRect({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual(box(5, 5, 5, 5));
  });

  it("fails closed on a coordinate that is not a number", () => {
    const rect = selectionRect({ x: Number.NaN, y: 0 }, { x: 10, y: 10 });
    expect(rectsTouch(rect, box(0, 0, 10, 10))).toBe(false);
  });
});

describe("rectsTouch", () => {
  it("needs a positive area of overlap", () => {
    expect(rectsTouch(box(0, 0, 10, 10), box(5, 5, 15, 15))).toBe(true);
    expect(rectsTouch(box(0, 0, 10, 10), box(2, 2, 8, 8))).toBe(true);
    expect(rectsTouch(box(0, 0, 10, 10), box(10, 0, 20, 10))).toBe(false);
    expect(rectsTouch(box(0, 0, 10, 10), box(0, 10, 10, 20))).toBe(false);
    expect(rectsTouch(box(0, 0, 10, 10), box(20, 0, 30, 10))).toBe(false);
  });

  it("never touches a box with no width or no height", () => {
    expect(rectsTouch(box(0, 0, 10, 10), box(5, 5, 5, 5))).toBe(false);
    expect(rectsTouch(box(5, 0, 5, 10), box(0, 0, 10, 10))).toBe(false);
    expect(rectsTouch(box(0, 5, 10, 5), box(0, 0, 10, 10))).toBe(false);
  });
});

describe("rectContains", () => {
  it("counts a shared edge as covered", () => {
    expect(rectContains(box(0, 0, 10, 10), box(0, 0, 10, 10))).toBe(true);
    expect(rectContains(box(0, 0, 10, 10), box(0, 0, 5, 5))).toBe(true);
    expect(rectContains(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(true);
  });

  it("refuses a box that sticks out on any side", () => {
    expect(rectContains(box(0, 0, 10, 10), box(5, 5, 15, 10))).toBe(false);
    expect(rectContains(box(0, 0, 10, 10), box(-1, 0, 5, 5))).toBe(false);
    expect(rectContains(box(0, 0, 10, 10), box(0, -1, 5, 5))).toBe(false);
    expect(rectContains(box(0, 0, 10, 10), box(0, 6, 5, 11))).toBe(false);
  });
});

describe("idsInMarquee", () => {
  const items = [
    item("a", box(0, 0, 10, 10)),
    item("b", box(20, 0, 30, 10)),
    item("c", box(0, 20, 10, 30)),
  ];
  const marquee = box(5, 5, 25, 15);

  it("selects everything it touches, in item order", () => {
    expect(idsInMarquee(marquee, items)).toEqual(["a", "b"]);
  });

  it("selects only what it encloses when asked to", () => {
    expect(idsInMarquee(marquee, items, { mode: "contain" })).toEqual([]);
    expect(idsInMarquee(box(0, 0, 10, 10), items, { mode: "contain" })).toEqual(["a"]);
  });

  it("keeps the base selection in front, once", () => {
    expect(idsInMarquee(marquee, items, { base: ["z", "a"] })).toEqual(["z", "a", "b"]);
  });

  it("answers the base when the rectangle touches nothing", () => {
    expect(idsInMarquee(box(100, 100, 110, 110), items)).toEqual([]);
    expect(idsInMarquee(box(100, 100, 110, 110), items, { base: ["z"] })).toEqual(["z"]);
  });

  it("answers nothing for no items", () => {
    expect(idsInMarquee(marquee, [])).toEqual([]);
  });
});

describe("reconcileSelection", () => {
  it("keeps the survivors in list order and reports what it dropped", () => {
    expect(reconcileSelection(["a", "c"], ["a", "b"])).toEqual({
      selected: ["a"],
      dropped: ["c"],
      outside: ["c"],
      anchor: null,
    });
  });

  it("keeps ids the list does not name when the caller asks", () => {
    expect(reconcileSelection(["a", "c"], ["a", "b"], { outside: "keep" })).toEqual({
      selected: ["a", "c"],
      dropped: [],
      outside: ["c"],
      anchor: null,
    });
  });

  it("puts the survivors in the new list order, not their previous order", () => {
    expect(reconcileSelection(["a", "b"], ["b", "a", "c"]).selected).toEqual(["b", "a"]);
  });

  it("keeps an anchor that survived and drops one that did not", () => {
    expect(reconcileSelection(["a", "b"], ["a", "b"], { anchor: "b" }).anchor).toBe("b");
    expect(reconcileSelection(["a"], ["a"], { anchor: "gone" }).anchor).toBeNull();
    expect(reconcileSelection([], ["a"], { anchor: null }).anchor).toBeNull();
  });

  it("keeps an anchor the list no longer names when the selection keeps it", () => {
    const reconciled = reconcileSelection(["a", "c"], ["a"], { outside: "keep", anchor: "c" });
    expect(reconciled.anchor).toBe("c");
  });

  it("counts a duplicated id once, whichever side repeats it", () => {
    expect(reconcileSelection(["a", "a"], ["a"])).toEqual({
      selected: ["a"],
      dropped: [],
      outside: [],
      anchor: null,
    });
    expect(reconcileSelection(["a"], ["a", "a"]).selected).toEqual(["a"]);
  });

  it("reports every selected id when the list empties", () => {
    expect(reconcileSelection(["a", "b"], [])).toEqual({
      selected: [],
      dropped: ["a", "b"],
      outside: ["a", "b"],
      anchor: null,
    });
  });

  it("answers an empty selection for an empty one", () => {
    expect(reconcileSelection([], [])).toEqual({
      selected: [],
      dropped: [],
      outside: [],
      anchor: null,
    });
  });
});

describe("selectionDiff", () => {
  it("reports what a change added and removed", () => {
    expect(selectionDiff([], [])).toEqual({ added: [], removed: [] });
    expect(selectionDiff(["a"], ["a", "b"])).toEqual({ added: ["b"], removed: [] });
    expect(selectionDiff(["a", "b"], ["b"])).toEqual({ added: [], removed: ["a"] });
    expect(selectionDiff(["a"], ["b"])).toEqual({ added: ["b"], removed: ["a"] });
  });

  it("reports a repeated id once on either side", () => {
    expect(selectionDiff(["a", "a"], ["b", "b"])).toEqual({ added: ["b"], removed: ["a"] });
  });
});

describe("tokenSpans", () => {
  const tokens: TextToken[] = [
    { id: "a", text: "hello" },
    { id: "s", text: " ", kind: "space" },
    { id: "b", text: "world" },
    { id: "n", text: "\n", kind: "break" },
    { id: "c", text: "next" },
  ];

  it("lays the tokens end to end", () => {
    expect(tokenSpans(tokens)).toEqual([
      { id: "a", start: 0, end: 5, kind: "word" },
      { id: "s", start: 5, end: 6, kind: "space" },
      { id: "b", start: 6, end: 11, kind: "word" },
      { id: "n", start: 11, end: 12, kind: "break" },
      { id: "c", start: 12, end: 16, kind: "word" },
    ]);
  });

  it("defaults a token to a word, and gives an empty token no width", () => {
    expect(tokenSpans([{ id: "x", text: "" }])).toEqual([{ id: "x", start: 0, end: 0, kind: "word" }]);
    expect(tokenSpans([])).toEqual([]);
  });

  it("counts UTF-16 units, so a caret offset is the field's own", () => {
    expect(tokenSpans([{ id: "emoji", text: "\u{1f600}" }])[0]).toEqual({
      id: "emoji",
      start: 0,
      end: 2,
      kind: "word",
    });
  });

  it("finds the token a caret offset is in, and treats a boundary as the next token's", () => {
    const spans = tokenSpans(tokens);
    expect(tokenAt(spans, 0)?.id).toBe("a");
    expect(tokenAt(spans, 4)?.id).toBe("a");
    expect(tokenAt(spans, 5)?.id).toBe("s");
    expect(tokenAt(spans, 6)?.id).toBe("b");
    expect(tokenAt(spans, 11)?.id).toBe("n");
    expect(tokenAt(spans, 12)?.id).toBe("c");
    expect(tokenAt(spans, 16)).toBeUndefined();
    expect(tokenAt(spans, 99)).toBeUndefined();
    expect(tokenAt(spans, -1)).toBeUndefined();
    expect(tokenAt(spans, Number.NaN)).toBeUndefined();
    expect(tokenAt([], 0)).toBeUndefined();
  });

  it("selects the word under the caret, merging adjacent word tokens", () => {
    const spans = tokenSpans(tokens);
    expect(wordRangeAt(spans, 3)).toEqual({ start: 0, end: 5 });
    expect(wordRangeAt(spans, 8)).toEqual({ start: 6, end: 11 });
    expect(wordRangeAt(spans, 14)).toEqual({ start: 12, end: 16 });
    expect(wordRangeAt(spans, 0)).toEqual({ start: 0, end: 5 });
  });

  it("selects a run of spaces, an atomic token whole, and a break on its own", () => {
    const spaces = tokenSpans([
      { id: "s1", text: " ", kind: "space" },
      { id: "s2", text: "  ", kind: "space" },
    ]);
    expect(wordRangeAt(spaces, 0)).toEqual({ start: 0, end: 3 });
    expect(wordRangeAt(spaces, 1)).toEqual({ start: 0, end: 3 });

    const atomic = tokenSpans([
      { id: "at", text: "@" },
      { id: "chip", text: "ann", kind: "atomic" },
    ]);
    expect(wordRangeAt(atomic, 3)).toEqual({ start: 1, end: 4 });

    const breaks = tokenSpans([
      { id: "b1", text: "x" },
      { id: "break", text: "\n", kind: "break" },
    ]);
    expect(wordRangeAt(breaks, 1)).toEqual({ start: 1, end: 2 });
  });

  it("merges a word forwards from its first token, as well as backwards", () => {
    const merged = tokenSpans([
      { id: "x", text: "foo" },
      { id: "y", text: "bar" },
    ]);
    expect(wordRangeAt(merged, 1)).toEqual({ start: 0, end: 6 });
    expect(wordRangeAt(merged, 4)).toEqual({ start: 0, end: 6 });
  });

  it("selects nothing past the last token", () => {
    const spans = tokenSpans(tokens);
    expect(wordRangeAt(spans, 16)).toBeUndefined();
    expect(wordRangeAt([], 0)).toBeUndefined();
    expect(wordRangeAt(tokenSpans([{ id: "x", text: "" }]), 0)).toBeUndefined();
  });

  it("selects the line between hard breaks, never the break itself", () => {
    const spans = tokenSpans(tokens);
    expect(lineRangeAt(spans, 0)).toEqual({ start: 0, end: 11 });
    expect(lineRangeAt(spans, 10)).toEqual({ start: 0, end: 11 });
    expect(lineRangeAt(spans, 11)).toEqual({ start: 0, end: 11 });
    expect(lineRangeAt(spans, 12)).toEqual({ start: 12, end: 16 });
    expect(lineRangeAt(spans, 16)).toEqual({ start: 12, end: 16 });
    expect(lineRangeAt(spans, 99)).toEqual({ start: 12, end: 16 });
    expect(lineRangeAt(spans, -5)).toEqual({ start: 0, end: 11 });
    expect(lineRangeAt(spans, Number.NaN)).toEqual({ start: 0, end: 11 });
  });

  it("finds an empty line between two breaks", () => {
    const spans = tokenSpans([
      { id: "a", text: "a" },
      { id: "n1", text: "\n", kind: "break" },
      { id: "n2", text: "\n", kind: "break" },
      { id: "b", text: "b" },
    ]);
    expect(lineRangeAt(spans, 1)).toEqual({ start: 0, end: 1 });
    expect(lineRangeAt(spans, 2)).toEqual({ start: 2, end: 2 });
    expect(lineRangeAt(spans, 3)).toEqual({ start: 3, end: 4 });
    expect(lineRangeAt(spans, 4)).toEqual({ start: 3, end: 4 });
  });

  it("answers nothing for a token list with no lines", () => {
    expect(lineRangeAt([], 0)).toBeUndefined();
  });

  it("covers the tokens a span overlaps, in either direction", () => {
    const spans = tokenSpans(tokens);
    expect(tokensInSpan(spans, { start: 0, end: 6 })).toEqual(["a", "s"]);
    expect(tokensInSpan(spans, { start: 5, end: 6 })).toEqual(["s"]);
    expect(tokensInSpan(spans, { start: 6, end: 0 })).toEqual(["a", "s"]);
    expect(tokensInSpan(spans, { start: 0, end: 16 })).toEqual(["a", "s", "b", "n", "c"]);
  });

  it("covers the token a caret is in, and never a token with no width", () => {
    const spans = tokenSpans(tokens);
    expect(tokensInSpan(spans, { start: 3, end: 3 })).toEqual(["a"]);
    expect(tokensInSpan(spans, { start: 0, end: 0 })).toEqual([]);

    const empty = tokenSpans([
      { id: "a", text: "a" },
      { id: "zero", text: "" },
    ]);
    expect(tokensInSpan(empty, { start: 0, end: 2 })).toEqual(["a"]);
  });
});
