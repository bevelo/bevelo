import { describe, expect, it } from "vite-plus/test";
import {
  deleteWordSpan,
  isWordChar,
  lineColumnAt,
  lineSpanAt,
  lineStarts,
  moveCaretByWord,
  offsetAtLineColumn,
  replaceableSpan,
  selectAllSpan,
  snapToGrapheme,
  wordSpanAt,
} from "../../src/foundation/text-caret";

describe("lineStarts", () => {
  it("counts one line for a value with no break", () => {
    expect(lineStarts("")).toEqual([0]);
    expect(lineStarts("abc")).toEqual([0]);
  });

  it("treats CRLF as one break, not two", () => {
    expect(lineStarts("a\r\nb")).toEqual([0, 3]);
    expect(lineStarts("a\rb")).toEqual([0, 2]);
    expect(lineStarts("a\nb")).toEqual([0, 2]);
  });

  it("keeps the empty line a trailing break leaves", () => {
    expect(lineStarts("a\n")).toEqual([0, 2]);
    expect(lineStarts("\n\n")).toEqual([0, 1, 2]);
    expect(lineStarts("a\u2028b\u2029c")).toEqual([0, 2, 4]);
  });
});

describe("lineColumnAt", () => {
  it("is zero-based on both axes", () => {
    expect(lineColumnAt("ab\ncd", 0)).toEqual({ line: 0, column: 0 });
    expect(lineColumnAt("ab\ncd", 3)).toEqual({ line: 1, column: 0 });
    expect(lineColumnAt("ab\ncd", 4)).toEqual({ line: 1, column: 1 });
  });

  it("puts a caret after a CRLF on the next line's first column", () => {
    expect(lineColumnAt("ab\r\ncd", 4)).toEqual({ line: 1, column: 0 });
    // Offset 3 is between the CR and the LF: not a caret position, so it reports
    // the line's end rather than a column the browser cannot paint.
    expect(lineColumnAt("ab\r\ncd", 3)).toEqual({ line: 0, column: 2 });
  });

  it("clamps an offset that is not a caret position", () => {
    expect(lineColumnAt("ab", 99)).toEqual({ line: 0, column: 2 });
    expect(lineColumnAt("ab", -4)).toEqual({ line: 0, column: 0 });
    expect(lineColumnAt("ab", Number.NaN)).toEqual({ line: 0, column: 0 });
    expect(lineColumnAt("ab", 1.8)).toEqual({ line: 0, column: 1 });
  });

  it("counts columns in code units, so an emoji is several", () => {
    expect(lineColumnAt("a🎉b", 3)).toEqual({ line: 0, column: 3 });
    expect(lineColumnAt("\n🎉", 3)).toEqual({ line: 1, column: 2 });
  });
});

describe("offsetAtLineColumn", () => {
  const text = "ab\r\ncd\nef";

  it("round-trips every caret position of a mixed-break value", () => {
    const points: number[] = [];
    for (let offset = 0; offset <= text.length; offset += 1) {
      points.push(offsetAtLineColumn(text, lineColumnAt(text, offset).line, lineColumnAt(text, offset).column));
    }
    // The one offset that is not a caret position — between CR and LF — comes back
    // as the line end before it, and every other offset comes back as itself.
    expect(points).toEqual([0, 1, 2, 2, 4, 5, 6, 7, 8, 9]);
  });

  it("clamps the column to its own line, never the next one", () => {
    expect(offsetAtLineColumn("ab\ncd", 0, 99)).toBe(2);
    expect(offsetAtLineColumn("ab\ncd", 1, -3)).toBe(3);
  });

  it("clamps a line past the last to it", () => {
    expect(offsetAtLineColumn("ab\ncd", 9, 1)).toBe(4);
    expect(offsetAtLineColumn("ab\ncd", Number.NaN, 1)).toBe(1);
    expect(offsetAtLineColumn("", 0, Number.NaN)).toBe(0);
  });

  it("clamps a CRLF line's column to its text, not into the break", () => {
    expect(offsetAtLineColumn("ab\r\ncd", 0, 2)).toBe(2);
    expect(offsetAtLineColumn("ab\r\ncd", 0, 3)).toBe(2);
  });
});

describe("lineSpanAt", () => {
  it("excludes the break, so copying a line does not add one", () => {
    expect(lineSpanAt("ab\ncd", 1)).toEqual({ start: 0, end: 2 });
    expect(lineSpanAt("ab\ncd", 4)).toEqual({ start: 3, end: 5 });
    expect(lineSpanAt("ab\r\ncd", 2)).toEqual({ start: 0, end: 2 });
  });

  it("answers a zero-width span for the empty line after a trailing break", () => {
    expect(lineSpanAt("ab\n", 3)).toEqual({ start: 3, end: 3 });
    expect(lineSpanAt("", 0)).toEqual({ start: 0, end: 0 });
  });
});

describe("isWordChar", () => {
  it("accepts letters, digits, marks and connectors", () => {
    expect(isWordChar("a")).toBe(true);
    expect(isWordChar("7")).toBe(true);
    expect(isWordChar("e\u0301")).toBe(true);
    expect(isWordChar("_")).toBe(true);
    expect(isWordChar("日")).toBe(true);
  });

  it("rejects space, punctuation and an emoji", () => {
    expect(isWordChar(" ")).toBe(false);
    expect(isWordChar(",")).toBe(false);
    expect(isWordChar("🎉")).toBe(false);
  });
});

describe("wordSpanAt", () => {
  it("keeps punctuation that joins two letters", () => {
    expect(wordSpanAt("don't", 2)).toEqual({ start: 0, end: 5 });
    expect(wordSpanAt("state-of-the-art", 8)).toEqual({ start: 0, end: 16 });
    expect(wordSpanAt("3.14", 1)).toEqual({ start: 0, end: 4 });
    expect(wordSpanAt("foo_bar", 1)).toEqual({ start: 0, end: 7 });
  });

  it("does not drag a trailing comma into the word", () => {
    expect(wordSpanAt("foo, bar", 1)).toEqual({ start: 0, end: 3 });
    expect(wordSpanAt("foo, bar", 6)).toEqual({ start: 5, end: 8 });
  });

  it("gives the word before the caret to a boundary on its trailing punctuation", () => {
    expect(wordSpanAt("foo, bar", 3)).toEqual({ start: 0, end: 3 });
  });

  it("selects a space run and a lone punctuation run as themselves", () => {
    expect(wordSpanAt("foo,  bar", 5)).toEqual({ start: 4, end: 6 });
    expect(wordSpanAt("a - b", 2)).toEqual({ start: 2, end: 3 });
  });

  it("can keep only the word characters when asked", () => {
    expect(wordSpanAt("don't", 2, { punctuation: "separate" })).toEqual({ start: 0, end: 3 });
    expect(wordSpanAt("foo, bar", 3, { punctuation: "separate" })).toEqual({ start: 0, end: 3 });
  });

  it("never splits a cluster", () => {
    const family = "👨‍👩‍👧";
    const text = "a " + family + " b";
    expect(wordSpanAt(text, 3)).toEqual({ start: 2, end: 2 + family.length });
    expect(wordSpanAt(text, text.length - 1)).toEqual({ start: family.length + 3, end: text.length });
  });

  it("answers an empty span for an empty value and the last word past the end", () => {
    expect(wordSpanAt("", 0)).toEqual({ start: 0, end: 0 });
    expect(wordSpanAt("one two", 99)).toEqual({ start: 4, end: 7 });
  });
});

describe("moveCaretByWord", () => {
  it("goes to the end of the word on the right and the start of the left", () => {
    expect(moveCaretByWord("foo, bar", 0, "right")).toBe(3);
    expect(moveCaretByWord("foo, bar", 3, "right")).toBe(8);
    expect(moveCaretByWord("foo, bar", 8, "left")).toBe(5);
    expect(moveCaretByWord("foo, bar", 5, "left")).toBe(0);
  });

  it("settles at both ends instead of wrapping", () => {
    expect(moveCaretByWord("foo bar", 0, "left")).toBe(0);
    expect(moveCaretByWord("foo bar", 7, "right")).toBe(7);
    expect(moveCaretByWord("", 0, "right")).toBe(0);
  });

  it("stops after punctuation that touches a word when the policy attaches", () => {
    expect(moveCaretByWord("foo, bar", 0, "right", { punctuation: "attach" })).toBe(4);
    expect(moveCaretByWord("foo, bar", 4, "right", { punctuation: "attach" })).toBe(8);
    expect(moveCaretByWord("foo, bar", 8, "left", { punctuation: "attach" })).toBe(5);
    expect(moveCaretByWord("foo, bar", 5, "left", { punctuation: "attach" })).toBe(0);
  });

  it("stops after a punctuation run that stands alone when the policy attaches", () => {
    expect(moveCaretByWord("foo , bar", 0, "right", { punctuation: "attach" })).toBe(3);
    expect(moveCaretByWord("foo , bar", 3, "right", { punctuation: "attach" })).toBe(5);
    expect(moveCaretByWord("foo , bar", 5, "right", { punctuation: "attach" })).toBe(9);
  });

  it("crosses an apostrophe without stopping, so a contraction is one word", () => {
    expect(moveCaretByWord("don't stop", 0, "right")).toBe(5);
    expect(moveCaretByWord("don't stop", 5, "right")).toBe(10);
    expect(moveCaretByWord("don't stop", 10, "left")).toBe(6);
    expect(moveCaretByWord("don't stop", 6, "left")).toBe(0);
  });

  it("lands only on cluster boundaries", () => {
    const text = "a🎉 b\u0301c";
    const boundaries = new Set<number>();
    let at = 0;
    for (const cluster of ["a", "🎉", " ", "b\u0301", "c"]) {
      at += cluster.length;
      boundaries.add(at);
    }
    boundaries.add(0);
    for (let offset = 0; offset <= text.length; offset += 1) {
      for (const direction of ["left", "right"] as const) {
        expect(boundaries.has(moveCaretByWord(text, offset, direction))).toBe(true);
        const span = deleteWordSpan(text, offset, direction);
        expect(boundaries.has(direction === "right" ? span.end : span.start)).toBe(true);
      }
    }
  });
});

describe("deleteWordSpan", () => {
  it("deletes towards the key's stop point", () => {
    expect(deleteWordSpan("foo bar", 7, "left")).toEqual({ start: 4, end: 7 });
    expect(deleteWordSpan("foo bar", 0, "right")).toEqual({ start: 0, end: 3 });
    expect(deleteWordSpan("foo, bar", 8, "left", { punctuation: "attach" })).toEqual({ start: 5, end: 8 });
    expect(deleteWordSpan("foo, bar", 0, "right", { punctuation: "attach" })).toEqual({ start: 0, end: 4 });
  });

  it("answers an empty span at the edge", () => {
    expect(deleteWordSpan("foo", 0, "left")).toEqual({ start: 0, end: 0 });
    expect(deleteWordSpan("foo", 3, "right")).toEqual({ start: 3, end: 3 });
  });
});

describe("selectAllSpan", () => {
  it("selects the exact value, breaks included", () => {
    expect(selectAllSpan("a\nb")).toEqual({ start: 0, end: 3 });
    expect(selectAllSpan("")).toEqual({ start: 0, end: 0 });
  });

  it("does not trim, because a trailing space is a character the reader typed", () => {
    expect(selectAllSpan("a ")).toEqual({ start: 0, end: 2 });
  });
});

describe("snapToGrapheme", () => {
  it("moves out of a cluster in the direction asked for", () => {
    const text = "e\u0301x";
    expect(snapToGrapheme(text, 1, "before")).toBe(0);
    expect(snapToGrapheme(text, 1, "after")).toBe(2);
    expect(snapToGrapheme(text, 1)).toBe(0);
    expect(snapToGrapheme(text, 2)).toBe(2);
  });

  it("handles an astral cluster and a family emoji", () => {
    const text = "a👨‍👩‍👧b";
    expect(snapToGrapheme(text, 2, "before")).toBe(1);
    expect(snapToGrapheme(text, 2, "after")).toBe(9);
    expect(snapToGrapheme(text, 9)).toBe(9);
  });

  it("clamps past the end and answers zero for nothing", () => {
    expect(snapToGrapheme("ab", 99, "after")).toBe(2);
    expect(snapToGrapheme("ab", -1)).toBe(0);
    expect(snapToGrapheme("", 5)).toBe(0);
  });
});

describe("replaceableSpan", () => {
  it("widens a span that starts inside a cluster", () => {
    expect(replaceableSpan("e\u0301x", { start: 1, end: 1 })).toEqual({ start: 0, end: 2 });
    expect(replaceableSpan("e\u0301x", { start: 0, end: 1 })).toEqual({ start: 0, end: 2 });
  });

  it("normalises a reversed span", () => {
    expect(replaceableSpan("abcdef", { start: 4, end: 1 })).toEqual({ start: 1, end: 4 });
  });

  it("covers the whole composition when an edit overlaps it", () => {
    const text = "ab日c";
    expect(replaceableSpan(text, { start: 2, end: 3 }, { start: 1, end: 3 })).toEqual({ start: 1, end: 3 });
    expect(replaceableSpan(text, { start: 2, end: 4 }, { start: 1, end: 3 })).toEqual({ start: 1, end: 4 });
    expect(replaceableSpan(text, { start: 1, end: 2 }, { start: 1, end: 3 })).toEqual({ start: 1, end: 3 });
    // An edit that stops at the composition's edge is beside it, not inside it.
    expect(replaceableSpan(text, { start: 1, end: 2 }, { start: 2, end: 3 })).toEqual({ start: 1, end: 2 });
  });

  it("treats a caret inside the composition as inside it, and one on its edge as outside", () => {
    const text = "日ab";
    expect(replaceableSpan(text, { start: 1, end: 1 }, { start: 0, end: 2 })).toEqual({ start: 0, end: 2 });
    expect(replaceableSpan(text, { start: 0, end: 0 }, { start: 0, end: 2 })).toEqual({ start: 0, end: 0 });
    expect(replaceableSpan(text, { start: 2, end: 2 }, { start: 0, end: 2 })).toEqual({ start: 2, end: 2 });
  });

  it("leaves an edit beside the composition alone", () => {
    const text = "ab日c";
    expect(replaceableSpan(text, { start: 3, end: 4 }, { start: 2, end: 3 })).toEqual({ start: 3, end: 4 });
    expect(replaceableSpan(text, { start: 0, end: 2 }, { start: 2, end: 3 })).toEqual({ start: 0, end: 2 });
  });

  it("snaps a composition's edges to clusters before widening", () => {
    const text = "e\u0301日";
    expect(replaceableSpan(text, { start: 1, end: 3 }, { start: 1, end: 2 })).toEqual({ start: 0, end: 3 });
  });
});
