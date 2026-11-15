import { describe, expect, it } from "vite-plus/test";
import {
  COLOR_FORMATS,
  contrastRatio,
  formatColor,
  hexToRgb,
  hsvToRgb,
  mix,
  parseColor,
  relativeLuminance,
  rgbToHex,
  rgbToHsv,
} from "../src/foundation/color";

describe("hexToRgb", () => {
  it("expands shorthand and reads alpha", () => {
    expect(hexToRgb("#abc")).toEqual({ r: 170, g: 187, b: 204, a: 1 });
    expect(hexToRgb("#ff000080").a).toBe(0.5);
    expect(hexToRgb("#00ff0080").a).toBe(0.5);
    expect(hexToRgb("00FF00")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
  });

  it("accepts any colour parseColor accepts, and reads junk as black", () => {
    expect(hexToRgb("rgb(255, 0, 0)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(hexToRgb("hsl(120, 100%, 50%)")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
    expect(hexToRgb("not a colour")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(hexToRgb("")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });
});

describe("rgbToHex", () => {
  it("writes six digits when opaque and alpha only when translucent", () => {
    expect(rgbToHex({ r: 255, g: 0, b: 0, a: 1 })).toBe("#ff0000");
    expect(rgbToHex({ r: 0, g: 255, b: 0, a: 0.5 })).toBe("#00ff0080");
    expect(rgbToHex({ r: 0, g: 0, b: 0, a: 0 })).toBe("#00000000");
  });

  it("clamps channels that are out of range", () => {
    expect(rgbToHex({ r: 300, g: -20, b: 128, a: 1 })).toBe("#ff0080");
  });
});

describe("rgbToHsv and hsvToRgb", () => {
  it("converts primaries, grey and black", () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0, a: 1 })).toEqual({ h: 0, s: 1, v: 1, a: 1 });
    expect(rgbToHsv({ r: 0, g: 255, b: 0, a: 1 })).toEqual({ h: 120, s: 1, v: 1, a: 1 });
    expect(rgbToHsv({ r: 0, g: 0, b: 255, a: 1 })).toEqual({ h: 240, s: 1, v: 1, a: 1 });
    expect(rgbToHsv({ r: 128, g: 128, b: 128, a: 1 })).toEqual({ h: 0, s: 0, v: 128 / 255, a: 1 });
    expect(rgbToHsv({ r: 0, g: 0, b: 0, a: 1 }).v).toBe(0);
  });

  it("wraps hue and clamps saturation and value", () => {
    expect(hsvToRgb({ h: 360, s: 1, v: 1, a: 1 })).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(hsvToRgb({ h: -120, s: 1, v: 1, a: 1 })).toEqual({ r: 0, g: 0, b: 255, a: 1 });
    expect(hsvToRgb({ h: 0, s: 2, v: 2, a: 1 })).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(hsvToRgb({ h: 0, s: 0, v: -1, a: 1 })).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });

  it("rounds alpha to the precision the picker shows", () => {
    expect(hsvToRgb({ h: 0, s: 1, v: 1, a: 0.5 }).a).toBe(0.5);
    expect(rgbToHex(hsvToRgb({ h: 0, s: 1, v: 1, a: 0.5 }))).toBe("#ff000080");
    expect(hsvToRgb({ h: 0, s: 1, v: 1, a: 7 }).a).toBe(1);
  });

  it("round-trips every channel through hsv", () => {
    for (const rgba of [
      { r: 12, g: 200, b: 88, a: 1 },
      { r: 3, g: 3, b: 3, a: 1 },
      { r: 255, g: 255, b: 0, a: 0.5 },
    ]) {
      expect(hsvToRgb(rgbToHsv(rgba))).toEqual(rgba);
    }
  });
});

describe("parseColor", () => {
  it("accepts hex with 3, 4, 6 and 8 digits", () => {
    expect(parseColor("#abc")).toBe("#aabbcc");
    expect(parseColor("#abcd")).toBe("#aabbccdd");
    expect(parseColor("FF0000")).toBe("#ff0000");
    expect(parseColor("  #ff000080  ")).toBe("#ff000080");
  });

  it("accepts rgb() and rgba(), with percentages for alpha", () => {
    expect(parseColor("rgb(255, 0, 0)")).toBe("#ff0000");
    expect(parseColor("rgba(255, 0, 0, 0.5)")).toBe("#ff000080");
    expect(parseColor("rgba(255 0 0 / 50%)")).toBe("#ff000080");
    expect(parseColor("rgb(300, -10, 0)")).toBe("#ff0000");
  });

  it("accepts hsl() and hsla()", () => {
    expect(parseColor("hsl(120, 100%, 50%)")).toBe("#00ff00");
    expect(parseColor("hsla(0, 100%, 50%, 0.25)")).toBe("#ff000040");
    expect(parseColor("hsl(480, 100%, 50%)")).toBe("#00ff00");
  });

  it("returns undefined for anything that is not a colour", () => {
    expect(parseColor("rgb(1, 2)")).toBeUndefined();
    expect(parseColor("rgb(a, b, c)")).toBeUndefined();
    expect(parseColor("hsl(1, 2%)")).toBeUndefined();
    expect(parseColor("not-a-colour")).toBeUndefined();
    expect(parseColor("#12")).toBeUndefined();
    expect(parseColor("")).toBeUndefined();
    expect(parseColor("   ")).toBeUndefined();
  });
});

describe("formatColor", () => {
  it("writes hex, rgb and hsl, and alpha only when translucent", () => {
    expect(formatColor("#ff0000", "hex")).toBe("#ff0000");
    expect(formatColor("#ff0000", "rgb")).toBe("rgb(255, 0, 0)");
    expect(formatColor("#ff0000", "hsl")).toBe("hsl(0, 100%, 50%)");
    expect(formatColor("rgba(255, 0, 0, 0.5)", "rgb")).toBe("rgba(255, 0, 0, 0.5)");
    expect(formatColor("#00ff0080", "hsl")).toBe("hsla(120, 100%, 50%, 0.5)");
  });

  it("normalises before formatting, and treats junk as black", () => {
    expect(formatColor("#ABC", "hex")).toBe("#aabbcc");
    expect(formatColor("rgb(1,2,3)", "hex")).toBe("#010203");
    expect(formatColor("nope", "rgb")).toBe("rgb(0, 0, 0)");
  });

  it("publishes the formats it can write", () => {
    expect(COLOR_FORMATS).toEqual(["hex", "rgb", "hsl"]);
  });
});

describe("contrastRatio and relativeLuminance", () => {
  it("gives the WCAG luminance extremes", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBe(1);
    expect(relativeLuminance({ r: 255, g: 255, b: 255, a: 1 })).toBe(1);
    expect(relativeLuminance("#808080")).toBeGreaterThan(0);
    expect(relativeLuminance("#808080")).toBeLessThan(0.5);
  });

  it("gives 21:1 for black on white and 1:1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#3366cc", "#3366cc")).toBeCloseTo(1, 10);
    expect(contrastRatio({ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 })).toBeCloseTo(21, 5);
  });

  it("crosses the 4.5 body-text threshold where WCAG says it does", () => {
    // #767676 is the canonical "just passes on white" grey; #777777 is just below.
    expect(contrastRatio("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#767676", "#ffffff")).toBeLessThan(4.55);
    expect(contrastRatio("#777777", "#ffffff")).toBeLessThan(4.5);
    expect(contrastRatio("#ffffff", "#767676")).toBeGreaterThanOrEqual(4.5);
  });

  it("crosses the 3:1 large-text and non-text threshold", () => {
    // #949494 passes the 3:1 threshold on white but not the 4.5 one, which is
    // exactly the distinction the two WCAG numbers exist to make.
    expect(contrastRatio("#949494", "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(contrastRatio("#949494", "#ffffff")).toBeLessThan(4.5);
    expect(contrastRatio("#999999", "#ffffff")).toBeLessThan(3);
  });

  it("ignores alpha, because contrast is measured on what is seen", () => {
    expect(contrastRatio("#00000080", "#ffffff")).toBeCloseTo(
      contrastRatio("#000000", "#ffffff"),
      10,
    );
  });
});

describe("mix", () => {
  it("interpolates channels in sRGB", () => {
    expect(mix(hexToRgb("#ff0000"), hexToRgb("#0000ff"))).toEqual({
      r: 128,
      g: 0,
      b: 128,
      a: 1,
    });
    expect(mix(hexToRgb("#000000"), hexToRgb("#ffffff"), 0.25)).toEqual({
      r: 64,
      g: 64,
      b: 64,
      a: 1,
    });
  });

  it("returns the ends at 0 and 1, and clamps the share", () => {
    const from = hexToRgb("#123456");
    const to = hexToRgb("#abcdef");
    expect(mix(from, to, 0)).toEqual(from);
    expect(mix(from, to, 1)).toEqual(to);
    expect(mix(from, to, -1)).toEqual(from);
    expect(mix(from, to, 2)).toEqual(to);
  });

  it("interpolates alpha too", () => {
    expect(mix(hexToRgb("#ff000080"), hexToRgb("#ff000000"), 0.5).a).toBe(0.25);
  });
});
