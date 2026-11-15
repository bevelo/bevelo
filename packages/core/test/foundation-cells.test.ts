import { describe, expect, it } from "vite-plus/test";
import { cellBounds, cellsToText, textToCells } from "../src/foundation/cells";

describe("cellBounds", () => {
  it("normalises a range dragged in either direction", () => {
    expect(cellBounds({ anchor: { row: 1, column: 2 }, end: { row: 3, column: 0 } })).toEqual({
      top: 1,
      bottom: 3,
      left: 0,
      right: 2,
    });
    expect(cellBounds({ anchor: { row: 4, column: 4 }, end: { row: 0, column: 1 } })).toEqual({
      top: 0,
      bottom: 4,
      left: 1,
      right: 4,
    });
  });

  it("keeps a single cell as a box with no interior", () => {
    expect(cellBounds({ anchor: { row: 2, column: 2 }, end: { row: 2, column: 2 } })).toEqual({
      top: 2,
      bottom: 2,
      left: 2,
      right: 2,
    });
  });

  it("does not clamp to a grid it does not know", () => {
    expect(cellBounds({ anchor: { row: -1, column: 9 }, end: { row: 0, column: 9 } })).toEqual({
      top: -1,
      bottom: 0,
      left: 9,
      right: 9,
    });
  });
});

describe("cellsToText", () => {
  const rows = [
    ["Stop", "Nights", "Hotel"],
    ["Porto", "3", "276"],
    ["Bologna", "2", "236"],
  ];

  it("copies the whole grid without a trailing newline", () => {
    expect(cellsToText(rows)).toBe("Stop\tNights\tHotel\nPorto\t3\t276\nBologna\t2\t236");
  });

  it("copies the box it is given, clipped cell by cell", () => {
    expect(cellsToText(rows, { top: 1, bottom: 2, left: 1, right: 2 })).toBe("3\t276\n2\t236");
    expect(cellsToText(rows, { top: 2, bottom: 2, left: 2, right: 2 })).toBe("236");
  });

  it("pads a box that runs past the grid with empty cells", () => {
    expect(cellsToText(rows, { top: 0, bottom: 1, left: 2, right: 4 })).toBe(
      "Hotel\t\t\n276\t\t",
    );
  });

  it("uses the widest row, so a ragged grid copies as a rectangle", () => {
    expect(cellsToText([["a"], ["b", "c"]])).toBe("a\t\nb\tc");
  });

  it("answers empty text for nothing to copy", () => {
    expect(cellsToText([])).toBe("");
    expect(cellsToText([[]])).toBe("");
    expect(cellsToText(rows, { top: 3, bottom: 1, left: 0, right: 2 })).toBe("");
  });
});

describe("textToCells", () => {
  it("splits rows on newline and cells on tabs", () => {
    expect(textToCells("a\tb\nc\td")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("drops one trailing newline, not the last row", () => {
    expect(textToCells("a\tb\n")).toEqual([["a", "b"]]);
    expect(textToCells("a\n\n")).toEqual([["a"], [""]]);
  });

  it("accepts Windows and old-Mac line endings", () => {
    expect(textToCells("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(textToCells("a\rb")).toEqual([["a"], ["b"]]);
  });

  it("keeps blank cells and blank rows", () => {
    expect(textToCells("a\t\t")).toEqual([["a", "", ""]]);
    expect(textToCells("\ta")).toEqual([["", "a"]]);
    expect(textToCells("\n")).toEqual([]);
  });

  it("pastes nothing for empty text", () => {
    expect(textToCells("")).toEqual([]);
  });

  it("round-trips the text it produced", () => {
    const rows = [
      ["Stop", "Nights", ""],
      ["Porto", "3", "276"],
    ];
    expect(textToCells(cellsToText(rows))).toEqual(rows);
  });
});
