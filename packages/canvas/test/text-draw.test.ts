// @vitest-environment node
// drawTextBlock: wrapped, top-left aligned, clipped, and with its context state put back.
//
// The measure is a fixed ten units a character, so the wrap is exact and the expected lines can be
// worked out by hand. The recorder keeps the order of calls, because the clip has to come before the
// text and the restore has to come after it: that order is what keeps a block from leaking its clip.

import { describe, expect, it } from "vite-plus/test";
import { drawTextBlock, TEXT_FONT_FAMILY, TEXT_FONT_SIZE, TEXT_LINE_HEIGHT } from "../src/draw";
import type { CanvasStyle, MeasureText } from "../src/draw";

interface Call {
  readonly call: string;
  readonly args: readonly unknown[];
}

/** A 2D context that records the calls a text block makes, and holds its style as plain fields. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const ctx: Record<string, unknown> = {
    lineWidth: 1,
    strokeStyle: "",
    fillStyle: "",
    globalAlpha: 1,
    font: "",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowColor: "transparent",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  for (const name of ["save", "restore", "beginPath", "rect", "clip", "fillText", "setLineDash"]) {
    ctx[name] = (...args: unknown[]): void => {
      calls.push({ call: name, args });
    };
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** Ten world units a character: the wrap is then exact and easy to check by hand. */
const measure: MeasureText = (text) => text.length * 10;

/** The text lines a block drew, in the order they were drawn, with their positions. */
function linesOf(calls: readonly Call[]): { text: unknown; x: unknown; y: unknown }[] {
  return calls
    .filter((entry) => entry.call === "fillText")
    .map((entry) => ({ text: entry.args[0], x: entry.args[1], y: entry.args[2] }));
}

const RECT = { x: 100, y: 200, width: 50, height: 200 };
const STYLE: CanvasStyle = { fill: "#222" };

describe("canvas: drawTextBlock wrapping", () => {
  it("wraps greedily: a line takes words while the next one fits, and starts a new one when it does not", () => {
    const { ctx, calls } = recorder();
    // Five characters fit in 50 units: "aa bb" is 50, and "aa bb cc" would be 80.
    drawTextBlock(ctx, RECT, "aa bb cc dd", STYLE, measure);
    expect(linesOf(calls).map((line) => line.text)).toEqual(["aa bb", "cc dd"]);
  });

  it("breaks paragraphs at newlines, whatever the width", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, { ...RECT, width: 500 }, "one\ntwo", STYLE, measure);
    expect(linesOf(calls).map((line) => line.text)).toEqual(["one", "two"]);
  });

  it("gives a word wider than the box a line of its own, and does not break it mid-word", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, RECT, "tiny enormouslongword end", STYLE, measure);
    expect(linesOf(calls).map((line) => line.text)).toEqual(["tiny", "enormouslongword", "end"]);
  });

  it("places each line one line height below the one before it", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, RECT, "aa bb cc dd", STYLE, measure);
    // A line is the font size times the line-height multiple below the one before it.
    expect(linesOf(calls).map((line) => line.y)).toEqual([RECT.y, RECT.y + TEXT_FONT_SIZE * TEXT_LINE_HEIGHT]);
  });
});

describe("canvas: drawTextBlock alignment and font", () => {
  it("aligns top-left: the lines start at the box's left edge and top edge", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, RECT, "aa", STYLE, measure);
    expect(linesOf(calls)[0]).toEqual({ text: "aa", x: RECT.x, y: RECT.y });
    expect(ctx.textAlign).toBe("left");
    expect(ctx.textBaseline).toBe("top");
  });

  it("sets the block's font from the exported size and family", () => {
    const { ctx } = recorder();
    drawTextBlock(ctx, RECT, "aa", STYLE, measure);
    expect(ctx.font).toBe(`${TEXT_FONT_SIZE}px ${TEXT_FONT_FAMILY}`);
  });

  it("uses the fill colour for the text, and the stroke colour when there is no fill", () => {
    const filled = recorder();
    drawTextBlock(filled.ctx, RECT, "aa", { fill: "#222" }, measure);
    expect(filled.ctx.fillStyle).toBe("#222");

    const stroked = recorder();
    drawTextBlock(stroked.ctx, RECT, "aa", { stroke: "#900" }, measure);
    expect(stroked.ctx.fillStyle).toBe("#900");
  });
});

describe("canvas: drawTextBlock context discipline", () => {
  it("clips to the box before any text is drawn, and restores after the last line", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, RECT, "aa bb cc dd", STYLE, measure);
    const names = calls.map((entry) => entry.call);
    expect(names[0]).toBe("save");
    expect(names.indexOf("clip")).toBeLessThan(names.indexOf("fillText"));
    expect(names[names.length - 1]).toBe("restore");
    expect(names.filter((name) => name === "save")).toHaveLength(names.filter((name) => name === "restore").length);
  });

  it("restores the context even when a line fails to draw", () => {
    const { ctx, calls } = recorder();
    (ctx as unknown as { fillText: () => void }).fillText = () => {
      throw new Error("the host's text backend failed");
    };
    expect(() => drawTextBlock(ctx, RECT, "aa", STYLE, measure)).toThrow("backend failed");
    expect(calls.map((entry) => entry.call)).toContain("restore");
  });

  it("paints nothing for empty text, or for a style with neither a fill nor a stroke", () => {
    const empty = recorder();
    drawTextBlock(empty.ctx, RECT, "", STYLE, measure);
    expect(empty.calls).toEqual([]);

    const uncoloured = recorder();
    drawTextBlock(uncoloured.ctx, RECT, "aa", {}, measure);
    expect(uncoloured.calls).toEqual([]);
  });
});

describe("canvas: drawTextBlock output is pinned", () => {
  it("records the same calls, in the same order, with the same arguments", () => {
    const { ctx, calls } = recorder();
    drawTextBlock(ctx, RECT, "aa bb cc\n\ntiny enormouslongword", STYLE, measure);
    // The sequence the block drew before its wrap moved into layoutText, written out by hand.
    expect(calls).toEqual([
      { call: "save", args: [] },
      { call: "setLineDash", args: [[]] },
      { call: "beginPath", args: [] },
      { call: "rect", args: [RECT.x, RECT.y, RECT.width, RECT.height] },
      { call: "clip", args: [] },
      { call: "fillText", args: ["aa bb", RECT.x, RECT.y + 0 * TEXT_FONT_SIZE * TEXT_LINE_HEIGHT] },
      { call: "fillText", args: ["cc", RECT.x, RECT.y + 1 * TEXT_FONT_SIZE * TEXT_LINE_HEIGHT] },
      { call: "fillText", args: ["", RECT.x, RECT.y + 2 * TEXT_FONT_SIZE * TEXT_LINE_HEIGHT] },
      { call: "fillText", args: ["tiny", RECT.x, RECT.y + 3 * TEXT_FONT_SIZE * TEXT_LINE_HEIGHT] },
      { call: "fillText", args: ["enormouslongword", RECT.x, RECT.y + 4 * TEXT_FONT_SIZE * TEXT_LINE_HEIGHT] },
      { call: "restore", args: [] },
    ]);
  });
});
