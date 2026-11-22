import { describe, expect, it } from "vite-plus/test";
import { mixValue, parseValue } from "../src/pure/values";
import type { ParsedValue } from "../src/pure/types";

/** The colour fields of a parsed value, or a loud failure: a test helper may assert its own type. */
function color(input: string): { r: number; g: number; b: number; a: number } {
  const value = parseValue(input);
  if (value.kind !== "color") throw new Error(`expected a colour from ${input}, received ${value.kind}`);
  const { r, g, b, a } = value;
  return { r, g, b, a };
}

/** The complex fields of a parsed value, or a loud failure. */
function complex(input: string): { values: readonly number[]; format: (values: readonly number[]) => string } {
  const value = parseValue(input);
  if (value.kind !== "complex") throw new Error(`expected a complex value from ${input}, received ${value.kind}`);
  return value;
}

describe("parseValue: numbers and units", () => {
  it("reads numbers with and without a unit", () => {
    expect(parseValue(12)).toEqual({ kind: "number", value: 12 });
    expect(parseValue("12")).toEqual({ kind: "number", value: 12 });
    expect(parseValue(" -2.5 ")).toEqual({ kind: "number", value: -2.5 });
    expect(parseValue("12px")).toEqual({ kind: "unit", value: 12, unit: "px" });
    expect(parseValue("-2.5rem")).toEqual({ kind: "unit", value: -2.5, unit: "rem" });
    expect(parseValue(".5em")).toEqual({ kind: "unit", value: 0.5, unit: "em" });
    expect(parseValue("50%")).toEqual({ kind: "unit", value: 50, unit: "%" });
    expect(parseValue("1.5turn")).toEqual({ kind: "unit", value: 1.5, unit: "turn" });
    expect(parseValue("90deg")).toEqual({ kind: "unit", value: 90, unit: "deg" });
  });

  it("normalises the unit's case, because CSS units are case-insensitive", () => {
    expect(parseValue("12PX")).toEqual({ kind: "unit", value: 12, unit: "px" });
  });

  it("keeps a number with a unit it does not know opaque", () => {
    // Treating any suffix as a unit turns a typo into an animation to a value we
    // cannot express, so the unknown case is a jump instead.
    expect(parseValue("1fr")).toEqual({ kind: "opaque", text: "1fr" });
    expect(parseValue("12furlong")).toEqual({ kind: "opaque", text: "12furlong" });
  });

  it("keeps the unparseable opaque", () => {
    expect(parseValue("auto").kind).toBe("opaque");
    expect(parseValue("").kind).toBe("opaque");
    expect(parseValue("   ").kind).toBe("opaque");
    expect(parseValue(Number.NaN).kind).toBe("opaque");
    expect(parseValue(Number.POSITIVE_INFINITY).kind).toBe("opaque");
  });

  it("never throws on user input", () => {
    const inputs = [
      "",
      "   ",
      "auto",
      "none",
      "--x",
      "url(foo.png)",
      "#zz",
      "#12345",
      "rgb(",
      "rgb(1,2)",
      "hsl(120)",
      "1e",
      "calc(100% - 10px)",
      "0 0 0 / 50%",
    ];
    for (const input of inputs) {
      expect(() => parseValue(input)).not.toThrow();
      expect(["number", "unit", "color", "complex", "opaque"]).toContain(parseValue(input).kind);
    }
  });
});

describe("parseValue: colours", () => {
  it("reads 3, 4, 6 and 8 digit hex", () => {
    expect(color("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(color("#abc")).toEqual({ r: 170, g: 187, b: 204, a: 1 });
    expect(color("#ffff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(color("#0000")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(color("#ff0000")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(color("#FF000080")).toEqual({ r: 255, g: 0, b: 0, a: 128 / 255 });
  });

  it("reads rgb() and rgba(), in both syntaxes, including percentages", () => {
    expect(color("rgb(0, 0, 0)")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(color("rgba(255, 0, 0, 0.5)")).toEqual({ r: 255, g: 0, b: 0, a: 0.5 });
    expect(color("rgb(100% 0% 0%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(color("rgb(0 0 0 / 50%)")).toEqual({ r: 0, g: 0, b: 0, a: 0.5 });
    // An out-of-range channel is a colour we can still show, so it clamps.
    expect(color("rgb(300, -20, 0)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it("reads hsl() and hsla(), converting the hue to rgb", () => {
    expect(color("hsl(120, 100%, 50%)")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
    expect(color("hsl(240 100% 50%)")).toEqual({ r: 0, g: 0, b: 255, a: 1 });
    expect(color("hsla(0, 100%, 50%, 0.25)")).toEqual({ r: 255, g: 0, b: 0, a: 0.25 });
    expect(color("hsla(0 100% 50% / 25%)")).toEqual({ r: 255, g: 0, b: 0, a: 0.25 });
    // 0.5turn is 180deg: cyan, which also proves the turn conversion.
    expect(color("hsl(0.5turn 100% 50%)")).toEqual({ r: 0, g: 255, b: 255, a: 1 });
    expect(color("hsl(120deg 100% 50%)")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
    expect(color("hsl(50 100% 50%)")).toEqual({ r: 255, g: 213, b: 0, a: 1 });
  });

  it("keeps a broken colour opaque instead of interpolating its digits", () => {
    expect(parseValue("#12345").kind).toBe("opaque");
    expect(parseValue("rgb(1,2)").kind).toBe("opaque");
    expect(parseValue("hsl(120)").kind).toBe("opaque");
  });
});

describe("parseValue: complex strings", () => {
  it("keeps the template and the numbers it interpolates", () => {
    const value = complex("0px 4px");
    expect(value.values).toEqual([0, 4]);
    expect(value.format(value.values)).toBe("0px 4px");
  });

  it("does not treat digits inside an identifier as values", () => {
    // translate3d's 3 is part of the function name; interpolating it would rename
    // the function.
    const value = complex("translate3d(10px, 20px, 0)");
    expect(value.values).toEqual([10, 20, 0]);
    expect(value.format(value.values)).toBe("translate3d(10px, 20px, 0)");
  });

  it("treats a colour inside a complex string as the numbers it is made of", () => {
    // Three numbers from the prefix, four from rgba(): the colour is six numbers on
    // the same axis, which is why it needs no special case.
    const value = complex("0 0 0 rgba(0, 0, 0, 0.2)");
    expect(value.values).toEqual([0, 0, 0, 0, 0, 0, 0.2]);
    expect(value.format([1, 2, 3, 4, 5, 6, 7])).toBe("1 2 3 rgba(4, 5, 6, 7)");
  });

  it("leaves URL fragment identifiers untouched", () => {
    expect(parseValue("url(#fff)")).toEqual({ kind: "opaque", text: "url(#fff)" });
  });

  it("keeps hex colours inside complex strings animatable and valid", () => {
    const from = parseValue("5px 5px 50px #e2e8f0");
    const to = parseValue("5px 5px 5px #000");
    expect(mixValue(from, to, 0.5)).toBe("5px 5px 27.5px rgba(113, 116, 120, 1)");
    expect(mixValue(from, to, 1)).toBe("5px 5px 5px rgba(0, 0, 0, 1)");
  });
});

describe("mixValue", () => {
  it("mixes numbers", () => {
    expect(mixValue(parseValue(10), parseValue(20), 0.5)).toBe(15);
    expect(mixValue(parseValue(10), parseValue(20), 0)).toBe(10);
    expect(mixValue(parseValue(10), parseValue(20), 1)).toBe(20);
  });

  it("mixes values of the same unit, and keeps the unit", () => {
    expect(mixValue(parseValue("10px"), parseValue("20px"), 0.5)).toBe("15px");
    expect(mixValue(parseValue("10px"), parseValue("20px"), 0)).toBe("10px");
    expect(mixValue(parseValue("10px"), parseValue("20px"), 1)).toBe("20px");
  });

  it("falls back to the target on a unit mismatch", () => {
    // There is no converter here, so the target wins for the whole segment: an honest
    // jump, rather than adding px to % and landing somewhere plausible but wrong.
    for (const progress of [0, 0.5, 1]) {
      expect(mixValue(parseValue("10px"), parseValue("20%"), progress)).toBe("20%");
    }
  });

  it("mixes on the numeric axis when one side carries no unit", () => {
    expect(mixValue(parseValue(0), parseValue("10px"), 0.5)).toBe("5px");
    expect(mixValue(parseValue("10px"), parseValue(20), 0.5)).toBe(15);
  });

  it("mixes colours, alpha included", () => {
    expect(mixValue(parseValue("#000"), parseValue("#fff"), 0.5)).toBe("rgba(128, 128, 128, 1)");
    expect(mixValue(parseValue("#000"), parseValue("#fff"), 0)).toBe("rgba(0, 0, 0, 1)");
    expect(mixValue(parseValue("#000"), parseValue("#fff"), 1)).toBe("rgba(255, 255, 255, 1)");
    expect(mixValue(parseValue("#00000000"), parseValue("#ffffffff"), 0.5)).toBe("rgba(128, 128, 128, 0.5)");
  });

  it("mixes complex strings of the same shape and lands exactly on the target", () => {
    const from = parseValue("0px 4px rgba(0, 0, 0, 0)");
    const to = parseValue("10px 20px rgba(255, 255, 255, 1)");
    expect(mixValue(from, to, 0.5)).toBe("5px 12px rgba(127.5, 127.5, 127.5, 0.5)");
    expect(mixValue(from, to, 1)).toBe("10px 20px rgba(255, 255, 255, 1)");
    expect(mixValue(from, to, 0)).toBe("0px 4px rgba(0, 0, 0, 0)");
  });

  it("falls back to the target when the kinds or shapes do not match", () => {
    expect(mixValue(parseValue("0px"), parseValue("0px 0px"), 0.5)).toBe("0px 0px");
    expect(mixValue(parseValue("10px"), parseValue("auto"), 0.5)).toBe("auto");
    expect(mixValue(parseValue("auto"), parseValue(10), 0.5)).toBe(10);
    expect(mixValue(parseValue(1), parseValue("#fff"), 0.5)).toBe("rgba(255, 255, 255, 1)");
    expect(mixValue(parseValue("#fff"), parseValue(12), 0.5)).toBe(12);
  });

  it("lands on the target exactly at progress 1", () => {
    // Naive interpolation is one rounding away from the target: 0.1 + (0.3 - 0.1) is
    // 0.29999999999999993. A track finishes by writing this, so the target wins.
    expect(mixValue(parseValue(0.1), parseValue(0.3), 1)).toBe(0.3);
    expect(mixValue(parseValue("0.1px"), parseValue("0.3px"), 1)).toBe("0.3px");
    // A percentage channel is a legal fractional CSS value, so the endpoint keeps it
    // rather than rounding it to 128.
    expect(mixValue(parseValue("rgb(0 0 0)"), parseValue("rgb(50% 0% 0%)"), 1)).toBe("rgba(127.5, 0, 0, 1)");
    expect(mixValue(parseValue("0px 4px"), parseValue("0.1px 0.3px"), 1)).toBe("0.1px 0.3px");
  });

  it("clamps progress to 0..1", () => {
    expect(mixValue(parseValue(10), parseValue(20), -1)).toBe(10);
    expect(mixValue(parseValue(10), parseValue(20), Number.NaN)).toBe(10);
    expect(mixValue(parseValue(10), parseValue(20), 2)).toBe(20);
  });
});

describe("parseValue: clamping and other hue units", () => {
  it("clamps alpha into 0..1", () => {
    expect(color("rgba(0, 0, 0, 2)").a).toBe(1);
    expect(color("rgba(0, 0, 0, -1)").a).toBe(0);
  });

  it("reads rad and grad hues", () => {
    expect(color(`hsl(${Math.PI}rad 100% 50%)`)).toEqual({ r: 0, g: 255, b: 255, a: 1 });
    expect(color("hsl(200grad 100% 50%)")).toEqual({ r: 0, g: 255, b: 255, a: 1 });
  });

  it("tolerates saturation and lightness as bare numbers, and clamps them", () => {
    expect(color("hsl(120 100 50)")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
    // 200% / 150% clamp to full saturation and full lightness: white.
    expect(color("hsl(120 200% 150%)")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
  });

  it("rejects a colour whose channels are not numbers", () => {
    expect(parseValue("rgb(auto, 0, 0)").kind).toBe("opaque");
    expect(parseValue("rgba(0, 0, 0, auto)").kind).toBe("opaque");
    expect(parseValue("hsl(auto 100% 50%)").kind).toBe("opaque");
    expect(parseValue("hsl(120 auto 50%)").kind).toBe("opaque");
  });

  it("clamps a negative saturation to grey rather than rejecting it", () => {
    expect(color("hsl(120 -10% 50%)")).toEqual({ r: 128, g: 128, b: 128, a: 1 });
  });

  it("rejects a colour function it cannot read", () => {
    expect(parseValue("rgb(0 0 0 1 2)").kind).toBe("opaque");
    expect(parseValue("hsl(12px 100% 50%)").kind).toBe("opaque");
  });
});
