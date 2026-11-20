import { describe, expect, it } from "vite-plus/test";
import { morphPath } from "../src/pure/path";

describe("morphPath", () => {
  it("interpolates numbers between identical structures", () => {
    const morph = morphPath("M 0 0 L 10 10", "M 10 10 L 20 30");
    expect(morph.at(0)).toBe("M 0 0 L 10 10");
    expect(morph.at(0.5)).toBe("M 5 5 L 15 20");
    expect(morph.at(1)).toBe("M 10 10 L 20 30");
  });

  it("expands implicit repetition and the moveto-lineto rule consistently", () => {
    // "M 0 0 10 10" is moveto + implicit lineto; both sides must agree.
    const a = morphPath("M 0 0 10 10 20 0", "M 10 10 20 20 30 10");
    expect(a.commands).toBe(3);
    expect(a.at(0.5)).toBe("M 5 5 L 15 15 L 25 5");
  });

  it("keeps command letters and relative commands as authored", () => {
    const morph = morphPath("m 0 0 l 4 4 c 1 2 3 4 5 6 z", "m 10 10 l 14 14 c 11 12 13 14 15 16 z");
    expect(morph.at(0.5)).toBe("m 5 5 l 9 9 c 6 7 8 9 10 11 z");
  });

  it("clamps progress outside 0..1", () => {
    const morph = morphPath("M 0 0 L 10 0", "M 20 0 L 30 0");
    expect(morph.at(-1)).toBe("M 0 0 L 10 0");
    expect(morph.at(2)).toBe("M 20 0 L 30 0");
    expect(morph.at(Number.NaN)).toBe("M 0 0 L 10 0");
  });

  it("rejects different command counts with the divergence named", () => {
    expect(() => morphPath("M 0 0 L 1 1", "M 0 0 L 1 1 L 2 2")).toThrow(TypeError);
    expect(() => morphPath("M 0 0 L 1 1", "M 0 0 C 1 1 2 2 3 3")).toThrow(/command 1 differs/);
  });

  it("rejects arcs rather than guessing their interpolation", () => {
    expect(() => morphPath("M 0 0 A 5 5 0 0 1 10 10", "M 0 0 L 10 10")).toThrow(/arc/i);
  });

  it("rejects unparseable data instead of dropping characters", () => {
    expect(() => morphPath("M 0 0 @ 1 1", "M 0 0 L 1 1")).toThrow(TypeError);
    expect(() => morphPath("10 10 L 1 1", "M 0 0 L 1 1")).toThrow(TypeError);
  });

  it("handles exponents, signs and comma separators", () => {
    const morph = morphPath("M0,0L1e1-5", "M 10 10 L 20 0");
    expect(morph.at(0.5)).toBe("M 5 5 L 15 -2.5");
  });
});
