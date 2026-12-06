import { describe, expect, it } from "vite-plus/test";
import { fitTextLayout } from "../src/draw";

function charWidthMeasure(text: string, font?: string): number {
  const match = font?.match(/^([\d.]+)px/);
  const size = match ? Number(match[1]) : 14;
  return text.length * size * 0.55;
}

describe("fitTextLayout", () => {
  it("reports overflow in none mode and expands boxHeight in grow-box mode", () => {
    const text = "Quarterly roadmap review for platform infrastructure and distributed services";
    const none = fitTextLayout(text, { width: 120, height: 30 }, charWidthMeasure, {
      mode: "none",
      fontSize: 16,
      lineHeight: 1.2,
    });
    expect(none.fontSize).toBe(16);
    expect(none.scale).toBe(1);
    expect(none.overflowed).toBe(true);
    expect(none.boxHeight).toBe(30);

    const grown = fitTextLayout(text, { width: 120, height: 30 }, charWidthMeasure, {
      mode: "grow-box",
      fontSize: 16,
      lineHeight: 1.2,
    });
    expect(grown.fontSize).toBe(16);
    expect(grown.overflowed).toBe(false);
    expect(grown.boxHeight).toBe(grown.contentHeight);
    expect(grown.boxHeight).toBeGreaterThan(30);
  });

  it("shrinks font size to fit within box height and flags extreme overflow below minFontSize", () => {
    const text = "Presentation heading that needs deterministic autofit across clients";
    const shrunk = fitTextLayout(text, { width: 180, height: 48 }, charWidthMeasure, {
      mode: "shrink-text",
      fontSize: 24,
      minFontSize: 8,
      lineHeight: 1.2,
    });
    expect(shrunk.overflowed).toBe(false);
    expect(shrunk.fontSize).toBeLessThan(24);
    expect(shrunk.fontSize).toBeGreaterThanOrEqual(8);
    expect(shrunk.contentHeight).toBeLessThanOrEqual(48.001);
    expect(shrunk.scale).toBeCloseTo(shrunk.fontSize / 24, 6);

    const rerun = fitTextLayout(text, { width: 180, height: 48 }, charWidthMeasure, {
      mode: "shrink-text",
      fontSize: 24,
      minFontSize: 8,
      lineHeight: 1.2,
    });
    expect(rerun).toEqual(shrunk);

    const cramped = fitTextLayout(text.repeat(4), { width: 80, height: 20 }, charWidthMeasure, {
      mode: "shrink-text",
      fontSize: 20,
      minFontSize: 10,
    });
    expect(cramped.fontSize).toBe(10);
    expect(cramped.overflowed).toBe(true);
  });

  it("handles empty text and CJK wrapping cleanly", () => {
    expect(fitTextLayout("", { width: 100, height: 40 }, charWidthMeasure, { fontSize: 18 })).toEqual({
      fontSize: 18,
      scale: 1,
      lines: [],
      contentHeight: 0,
      boxHeight: 40,
      overflowed: false,
    });

    const cjk = fitTextLayout("架构设计与多端渲染验证演示文稿文本自适应测试", { width: 90, height: 40 }, charWidthMeasure, {
      mode: "shrink-text",
      fontSize: 16,
      minFontSize: 6,
    });
    expect(cjk.overflowed).toBe(false);
    expect(cjk.contentHeight).toBeLessThanOrEqual(40.001);
  });
});
