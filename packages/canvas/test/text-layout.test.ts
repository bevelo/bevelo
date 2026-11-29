// @vitest-environment node
// layoutText: the pure line breaker a text block paints from, on any target.
//
// The measure is ten units a character, so every break can be worked out by hand.

import { describe, expect, it } from "vite-plus/test";
import { layoutText, TEXT_FONT_FAMILY, TEXT_FONT_SIZE, TEXT_LINE_HEIGHT } from "../src/draw";
import type { MeasureText } from "../src/draw";

const measure: MeasureText = (text) => text.length * 10;

describe("canvas: layoutText", () => {
  it("breaks greedily and places each line one pitch below the last, from the block's top-left", () => {
    const lines = layoutText("aa bb cc dd", 50, measure);
    const pitch = TEXT_FONT_SIZE * TEXT_LINE_HEIGHT;
    expect(lines).toEqual([
      { text: "aa bb", x: 0, y: 0 },
      { text: "cc dd", x: 0, y: pitch },
    ]);
  });

  it("breaks at newlines and keeps an empty paragraph as an empty line", () => {
    expect(layoutText("one\n\ntwo", 500, measure).map((line) => line.text)).toEqual(["one", "", "two"]);
  });

  it("gives an over-wide word its own line without breaking it", () => {
    expect(layoutText("tiny enormouslongword end", 50, measure).map((line) => line.text)).toEqual([
      "tiny",
      "enormouslongword",
      "end",
    ]);
  });

  it("asks the measure about the block's font by default, and about the font it is given", () => {
    const fonts: Array<string | undefined> = [];
    const spy: MeasureText = (text, font) => {
      fonts.push(font);
      return measure(text, font);
    };
    layoutText("aa bb", 50, spy);
    layoutText("aa bb", 50, spy, { font: "20px serif" });
    expect(fonts).toEqual([`${TEXT_FONT_SIZE}px ${TEXT_FONT_FAMILY}`, "20px serif"]);
  });

  it("uses the font size and line-height multiple it is given for the pitch", () => {
    const lines = layoutText("a\nb\nc", 100, measure, { fontSize: 10, lineHeight: 2 });
    expect(lines.map((line) => line.y)).toEqual([0, 20, 40]);
  });

  it("calls only the measure: the same input lays out the same lines every time", () => {
    expect(layoutText("x y z w", 30, measure)).toEqual(layoutText("x y z w", 30, measure));
  });
});
