import { describe, expect, it } from "vite-plus/test";
import {
  COLOR_FORMATS,
  colorDistance,
  colorToRgba,
  contrastRatio,
  convertColor,
  formatColor,
  formatColorValue,
  hexToRgb,
  hsvToRgb,
  isInGamut,
  mix,
  mixPerceptual,
  namedColor,
  parseColor,
  pickForeground,
  readColor,
  relativeLuminance,
  rgbaToColor,
  rgbToHex,
  rgbToHsv,
  toGamut,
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

  it("accepts hsb() and hsba(), which are read as the same colour", () => {
    expect(parseColor("hsb(120, 100%, 100%)")).toBe("#00ff00");
    expect(parseColor("hsba(0, 100%, 100%, 0.25)")).toBe("#ff000040");
    expect(parseColor("hsb(120, 100%)")).toBeUndefined();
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
  it("writes hsb as hue, saturation and brightness, with alpha only when translucent", () => {
    expect(formatColor("#ff0000", "hsb")).toBe("hsb(0, 100%, 100%)");
    expect(formatColor("#808080", "hsb")).toBe("hsb(0, 0%, 50%)");
    expect(formatColor("#00ff0080", "hsb")).toBe("hsba(120, 100%, 100%, 0.5)");
  });

  it("writes hex, rgb and hsl, and alpha only when translucent", () => {
    expect(formatColor("#ff0000", "hex")).toBe("#ff0000");
    expect(formatColor("#ff0000", "rgb")).toBe("rgb(255, 0, 0)");
    expect(formatColor("#ff0000", "hsl")).toBe("hsl(0, 100%, 50%)");
    expect(formatColor("rgba(255, 0, 0, 0.5)", "rgb")).toBe("rgba(255, 0, 0, 0.5)");
    expect(formatColor("#00ff0080", "hsl")).toBe("hsla(120, 100%, 50%, 0.5)");
  });

  it("writes oklch, keeping the decimals its small channels need", () => {
    // Three significant decimals by default: a whole number would collapse red
    // to (1, 0, 29), which names a different colour, while more digits than this
    // are noise a person cannot act on.
    expect(formatColor("#ff0000", "oklch")).toBe("oklch(0.628 0.258 29.2)");
    expect(formatColor("#ff000080", "oklch")).toBe("oklch(0.628 0.258 29.2 / 0.5)");
  });

  it("normalises before formatting, and treats junk as black", () => {
    expect(formatColor("#ABC", "hex")).toBe("#aabbcc");
    expect(formatColor("rgb(1,2,3)", "hex")).toBe("#010203");
    expect(formatColor("nope", "rgb")).toBe("rgb(0, 0, 0)");
  });

  it("publishes the formats it can write", () => {
    expect(COLOR_FORMATS).toEqual(["hex", "rgb", "hsl", "hsb", "oklch"]);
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

describe("namedColor", () => {
  it("knows the CSS names, in any case and with spaces around them", () => {
    expect(namedColor("rebeccapurple")).toBe("#663399");
    expect(namedColor("  Grey ")).toBe("#808080");
    expect(namedColor("HOTPINK")).toBe("#ff69b4");
    expect(namedColor("notacolour")).toBeUndefined();
    expect(namedColor("")).toBeUndefined();
  });
});

describe("readColor", () => {
  it("reads a colour into the space it was written in", () => {
    const red = readColor("#ff0000");
    expect(red?.space).toBe("srgb");
    expect(red?.coords).toEqual([1, 0, 0]);
    expect(red?.alpha).toBe(1);
    const hsl = readColor("hsl(120 100% 50%)");
    expect(hsl).toEqual({ space: "hsl", coords: [120, 100, 50], alpha: 1 });
    const oklch = readColor("oklch(70% 40% 150)");
    expect(oklch?.space).toBe("oklch");
    // A percentage is a share of the channel's CSS range; chroma's range is 0.4.
    expect(oklch?.coords[0]).toBeCloseTo(0.7, 5);
    expect(oklch?.coords[1]).toBeCloseTo(0.16, 5);
    expect(oklch?.coords[2]).toBe(150);
  });

  it("reads percentages, alpha and the special names", () => {
    expect(readColor("rgb(100% 0% 0%)")?.coords).toEqual([1, 0, 0]);
    expect(readColor("#ff000080")?.alpha).toBeCloseTo(128 / 255, 6);
    expect(readColor("transparent")).toEqual({ space: "srgb", coords: [0, 0, 0], alpha: 0 });
    expect(colorToRgba(readColor("hotpink") ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 })).toEqual({
      r: 255,
      g: 105,
      b: 180,
      a: 1,
    });
  });

  it("is total about anything that is not a colour", () => {
    expect(readColor("")).toBeUndefined();
    expect(readColor("   ")).toBeUndefined();
    expect(readColor("rgb(1 2)")).toBeUndefined();
    expect(readColor("oklch(0.7 0.15)")).toBeUndefined();
    expect(readColor("oklch(0.7 0.15 30 / 50% / 1)")).toBeUndefined();
    expect(readColor("hsl(a, b, c)")).toBeUndefined();
  });
});

describe("parseColor with the wider grammar", () => {
  it("accepts names, transparent and oklch", () => {
    expect(parseColor("rebeccapurple")).toBe("#663399");
    expect(parseColor("transparent")).toBe("#00000000");
    expect(parseColor("rgb(100% 0% 0%)")).toBe("#ff0000");
    expect(parseColor("oklch(0.7 0.15 30)")).toMatch(/^#[0-9a-f]{6}$/u);
    expect(parseColor("oklch(0.7 0.15 30 / 50%)")).toMatch(/^#[0-9a-f]{8}$/u);
  });

  it("maps an oklch colour outside sRGB without turning it into another hue", () => {
    const hex = parseColor("oklch(0.7 0.4 150)");
    expect(hex).toBeDefined();
    const back = convertColor(readColor(hex ?? "#000000") ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 }, "oklch");
    // Lowering chroma keeps the hue the person typed; clipping would shift it.
    expect(back.coords[2]).toBeCloseTo(150, 0);
    expect(back.coords[0]).toBeCloseTo(0.7, 1);
    expect(back.coords[1]).toBeLessThan(0.4);
  });
});

describe("convertColor", () => {
  it("moves between sRGB, HSL, HSV and Oklch", () => {
    expect(convertColor({ space: "srgb", coords: [1, 0, 0], alpha: 1 }, "hsl").coords).toEqual([0, 100, 50]);
    expect(convertColor({ space: "hsl", coords: [120, 100, 50], alpha: 1 }, "srgb").coords.map(Math.round)).toEqual([
      0, 1, 0,
    ]);
    const oklch = convertColor({ space: "srgb", coords: [1, 0, 0], alpha: 1 }, "oklch").coords;
    expect(oklch[0]).toBeCloseTo(0.628, 2);
    expect(oklch[1]).toBeCloseTo(0.258, 2);
    expect(oklch[2]).toBeCloseTo(29.23, 1);
    const hsv = convertColor({ space: "hsl", coords: [120, 100, 50], alpha: 1 }, "hsv").coords;
    expect(hsv[0]).toBeCloseTo(120, 6);
    expect(hsv[1]).toBeCloseTo(1, 6);
    expect(hsv[2]).toBeCloseTo(1, 6);
  });

  it("returns the colour unchanged when it is already in the space", () => {
    const colour = readColor("#3366cc") ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 };
    expect(convertColor(colour, "srgb")).toBe(colour);
  });

  it("round-trips sRGB through Oklch without moving", () => {
    for (const hex of ["#123456", "#ff00aa", "#000000", "#ffffff", "#808080"]) {
      const colour = readColor(hex);
      if (colour === undefined) {
        throw new Error(`#${hex} should read`);
      }
      const round = convertColor(convertColor(colour, "oklch"), "srgb");
      expect(round.coords[0]).toBeCloseTo(colour.coords[0], 6);
      expect(round.coords[1]).toBeCloseTo(colour.coords[1], 6);
      expect(round.coords[2]).toBeCloseTo(colour.coords[2], 6);
    }
  });
});

describe("colorToRgba and rgbaToColor", () => {
  it("reads channels out of any space", () => {
    expect(colorToRgba({ space: "hsl", coords: [120, 100, 50], alpha: 1 })).toEqual({
      r: 0,
      g: 255,
      b: 0,
      a: 1,
    });
    expect(colorToRgba({ space: "hsv", coords: [240, 1, 1], alpha: 0.5 })).toEqual({
      r: 0,
      g: 0,
      b: 255,
      a: 0.5,
    });
    expect(rgbaToColor({ r: 0, g: 0, b: 255, a: 1 }, "hsl").coords).toEqual([240, 100, 50]);
    expect(rgbaToColor({ r: 255, g: 0, b: 0, a: 1 }, "oklch").coords[2]).toBeCloseTo(29.23, 1);
  });
});

describe("gamut", () => {
  it("says whether a screen can show the colour", () => {
    expect(isInGamut({ space: "srgb", coords: [1, 0, 0], alpha: 1 })).toBe(true);
    expect(isInGamut({ space: "oklch", coords: [0.5, 0, 0], alpha: 1 })).toBe(true);
    // A vivid green at chroma 0.4 is outside what sRGB can show.
    expect(isInGamut({ space: "oklch", coords: [0.7, 0.4, 150], alpha: 1 })).toBe(false);
  });

  it("maps into the gamut by lowering chroma and keeping lightness and hue", () => {
    const vivid = { space: "oklch", coords: [0.7, 0.4, 150], alpha: 1 } as const;
    const mapped = convertColor(toGamut(vivid), "oklch");
    expect(isInGamut(mapped)).toBe(true);
    expect(mapped.coords[0]).toBeCloseTo(0.7, 2);
    expect(mapped.coords[2]).toBeCloseTo(150, 2);
    expect(mapped.coords[1]).toBeLessThan(0.4);
    // Already inside: unchanged, and asking twice changes nothing.
    const inside = { space: "srgb", coords: [1, 0, 0], alpha: 1 } as const;
    expect(toGamut(inside)).toBe(inside);
    expect(toGamut(toGamut(vivid))).toEqual(toGamut(vivid));
  });
});

describe("colorDistance", () => {
  it("measures how different two colours look", () => {
    expect(colorDistance("#3366cc", "#3366cc")).toBe(0);
    expect(colorDistance("#000000", "#ffffff")).toBeCloseTo(1, 5);
    // A single step in the last bit of one channel is not something a person sees.
    expect(colorDistance("#ff0000", "#ff0001")).toBeLessThan(0.02);
    expect(colorDistance("#ff0000", "#00ff00")).toBeGreaterThan(0.3);
  });

  it("takes any of the shapes a colour comes in, and ignores alpha", () => {
    expect(colorDistance(hexToRgb("#ff0000"), "#ff0000")).toBe(0);
    expect(colorDistance(readColor("#ff000080") ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 }, "#ff0000")).toBe(0);
    expect(colorDistance("nope", "#000000")).toBeCloseTo(colorDistance("#000000", "#000000"), 10);
  });
});

describe("mixPerceptual", () => {
  it("returns the ends at 0 and 1", () => {
    expect(mixPerceptual("#ff0000", "#0000ff", 0)).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(mixPerceptual("#ff0000", "#0000ff", 1)).toEqual({ r: 0, g: 0, b: 255, a: 1 });
    expect(mixPerceptual("#ff0000", "#0000ff", -1)).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it("keeps the midpoint a colour instead of the grey sRGB produces", () => {
    const perceptual = mixPerceptual("#0000ff", "#ffff00");
    const channels = [perceptual.r, perceptual.g, perceptual.b];
    // sRGB's midpoint of blue and yellow is #808080; the perceptual one is not.
    expect(mix(hexToRgb("#0000ff"), hexToRgb("#ffff00"))).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(Math.max(...channels) - Math.min(...channels)).toBeGreaterThan(20);
  });

  it("premultiplies by alpha, so a fade does not go dark", () => {
    expect(mixPerceptual("#ff0000", "#ff000000", 0.5)).toEqual({ r: 255, g: 0, b: 0, a: 0.5 });
    expect(mixPerceptual("#ff000080", "#ff000000", 0.5).a).toBe(0.25);
    expect(mixPerceptual(hexToRgb("#ff0000"), hexToRgb("#0000ff"), 0.5)).toEqual(
      mixPerceptual("#ff0000", "#0000ff"),
    );
  });
});

describe("pickForeground", () => {
  it("picks the candidate with more contrast", () => {
    expect(pickForeground("#ffffff")).toEqual({ color: { r: 0, g: 0, b: 0, a: 1 }, contrast: 21, meetsTarget: true });
    expect(pickForeground("#000000").color).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(pickForeground("#767676").color).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(pickForeground(readColor("#ffffff") ?? { space: "srgb", coords: [0, 0, 0], alpha: 1 }).color).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });

  it("says when the target was not reached instead of quietly painting it", () => {
    expect(pickForeground("#777777", { target: 7 }).meetsTarget).toBe(false);
    expect(pickForeground("#777777").meetsTarget).toBe(true);
  });

  it("takes the host's own candidates", () => {
    const choice = pickForeground("#ffffff", { light: "#ff0000", dark: "#0000ff" });
    expect(choice.color).toEqual({ r: 0, g: 0, b: 255, a: 1 });
    expect(choice.contrast).toBeCloseTo(8.59, 1);
  });
});

describe("formatColorValue", () => {
  it("writes each space in its own CSS syntax", () => {
    const srgb = readColor("#ff0000");
    const hsl = readColor("hsl(120 100% 50%)");
    const oklch = readColor("oklch(0.7 0.15 30)");
    if (srgb === undefined || hsl === undefined || oklch === undefined) {
      throw new Error("the test's own colours should read");
    }
    expect(formatColorValue(srgb)).toBe("rgb(255, 0, 0)");
    expect(formatColorValue(hsl)).toBe("hsl(120, 100%, 50%)");
    expect(formatColorValue(oklch)).toBe("oklch(0.7 0.15 30)");
    expect(formatColorValue(readColor("oklch(0.7 0.15 30 / 50%)") ?? srgb)).toBe(
      "oklch(0.7 0.15 30 / 0.5)",
    );
    expect(formatColorValue(readColor("rgba(255, 0, 0, 0.5)") ?? srgb)).toBe("rgba(255, 0, 0, 0.5)");
  });

  it("writes HSV as the HSL it means, because CSS has no hsv()", () => {
    expect(formatColorValue(rgbaToColor({ r: 255, g: 0, b: 0, a: 1 }, "hsv"))).toBe("hsl(0, 100%, 50%)");
  });
});
