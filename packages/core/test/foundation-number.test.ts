import { describe, expect, it } from "vite-plus/test";
import {
  clampNumber,
  decimalsOf,
  formatNumber,
  parseNumber,
  percentOf,
  roundNumber,
  stepNumber,
} from "../src/foundation/number";

describe("decimalsOf", () => {
  it("counts the places a number needs to be written exactly", () => {
    expect(decimalsOf(0)).toBe(0);
    expect(decimalsOf(2)).toBe(0);
    expect(decimalsOf(-2)).toBe(0);
    expect(decimalsOf(0.1)).toBe(1);
    expect(decimalsOf(0.25)).toBe(2);
    expect(decimalsOf(1.005)).toBe(3);
  });

  it("caps at 20 and treats a non-finite value as zero places", () => {
    expect(decimalsOf(1e-21)).toBe(20);
    expect(decimalsOf(Number.NaN)).toBe(0);
    expect(decimalsOf(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("clampNumber", () => {
  it("clamps only against the bounds that exist", () => {
    expect(clampNumber(5, 1, 3)).toBe(3);
    expect(clampNumber(-5, 1, 3)).toBe(1);
    expect(clampNumber(2, 1, 3)).toBe(2);
    expect(clampNumber(5, undefined, undefined)).toBe(5);
    expect(clampNumber(-5, 0)).toBe(0);
    expect(clampNumber(50, undefined, 10)).toBe(10);
  });

  it("passes NaN through rather than inventing a bound", () => {
    expect(Number.isNaN(clampNumber(Number.NaN, 0, 10))).toBe(true);
  });
});

describe("roundNumber", () => {
  it("rounds to the places asked for", () => {
    expect(roundNumber(0.1 + 0.2, 1)).toBe(0.3);
    expect(roundNumber(1.2345, 2)).toBe(1.23);
    expect(roundNumber(2.5, 0)).toBe(3);
    expect(roundNumber(-2.5, 0)).toBe(-2);
    expect(roundNumber(1.6, 0)).toBe(2);
  });

  it("clamps places into a range the power of ten can hold", () => {
    expect(roundNumber(1.4, -1)).toBe(1);
    expect(roundNumber(1.4, 25)).toBe(roundNumber(1.4, 20));
  });
});

describe("stepNumber", () => {
  it("steps by the direction count, in the step's precision", () => {
    expect(stepNumber(0, 0.1, 1)).toBe(0.1);
    expect(stepNumber(0.2, 0.1, 1)).toBe(0.3);
    expect(stepNumber(0.2, 0.1, -1)).toBe(0.1);
    expect(stepNumber(50, 2, 10)).toBe(70);
    expect(stepNumber(2.5, 0.25, 2)).toBe(3);
  });

  it("never leaks floating point noise over repeated steps", () => {
    let value = 0;
    for (let index = 0; index < 3; index += 1) {
      value = stepNumber(value, 0.1, 1);
    }
    expect(value).toBe(0.3);
    expect(String(value)).toBe("0.3");
  });

  it("clamps to the bounds that exist", () => {
    expect(stepNumber(9, 1, 5, 0, 10)).toBe(10);
    expect(stepNumber(1, 1, -5, 0, 10)).toBe(0);
    expect(stepNumber(10, 1, 1, 0, 10)).toBe(10);
    expect(stepNumber(5, 1, 1)).toBe(6);
  });

  it("moves nowhere for a step that is not a usable number", () => {
    expect(stepNumber(5, 0, 1, 0, 10)).toBe(5);
    expect(stepNumber(5, -1, 1, 0, 10)).toBe(5);
    expect(stepNumber(5, Number.NaN, 1, 0, 10)).toBe(5);
    expect(stepNumber(5, 1, Number.NaN, 0, 10)).toBe(5);
    expect(Number.isNaN(stepNumber(Number.NaN, 1, 1, 0, 10))).toBe(true);
  });
});

describe("parseNumber", () => {
  it("reads plain, padded and exponent text", () => {
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber(" 42 ")).toBe(42);
    expect(parseNumber("-3")).toBe(-3);
    expect(parseNumber("1e3")).toBe(1000);
    expect(parseNumber("0x10")).toBe(16);
  });

  it("reads a localised decimal point and grouping", () => {
    expect(parseNumber("1,5")).toBe(1.5);
    expect(parseNumber("1,234")).toBe(1234);
    expect(parseNumber("1 234")).toBe(1234);
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1 234,5")).toBe(1234.5);
  });

  it("returns undefined for text that names no number", () => {
    expect(parseNumber("")).toBeUndefined();
    expect(parseNumber("   ")).toBeUndefined();
    expect(parseNumber("not a number")).toBeUndefined();
    expect(parseNumber("--1")).toBeUndefined();
    expect(parseNumber("1.2.3")).toBeUndefined();
  });

  it("clamps what it reads and falls back for what it cannot read", () => {
    expect(parseNumber("12", { min: 0, max: 10 })).toBe(10);
    expect(parseNumber("-12", { min: 0, max: 10 })).toBe(0);
    expect(parseNumber("7", { min: 10, max: 20 })).toBe(10);
    expect(parseNumber("", { fallback: 5 })).toBe(5);
    expect(parseNumber("nope", { fallback: 5 })).toBe(5);
  });
});

describe("formatNumber", () => {
  it("uses Intl's separators for the locale", () => {
    expect(formatNumber(1234.5, { locale: "en-US" })).toBe("1,234.5");
    expect(formatNumber(1234.5, { locale: "de-DE" })).toBe("1.234,5");
    expect(formatNumber(0.25, { locale: "en-US", style: "percent" })).toBe("25%");
  });

  it("formats currency and compact notation", () => {
    expect(
      formatNumber(1234.5, { locale: "en-US", style: "currency", currency: "USD" }),
    ).toBe("$1,234.50");
    expect(formatNumber(1500, { locale: "en-US", notation: "compact" })).toBe("1.5K");
  });

  it("uses the fallback for non-finite values and bad options", () => {
    expect(formatNumber(Number.NaN)).toBe("NaN");
    expect(formatNumber(Number.POSITIVE_INFINITY, { fallback: "\u2014" })).toBe("\u2014");
    expect(formatNumber(1, { locale: "not a locale", fallback: "?" })).toBe("?");
  });
});

describe("percentOf", () => {
  it("maps a value onto its share of the range, rounded to two decimals", () => {
    expect(percentOf(50, 0, 100)).toBe(50);
    expect(percentOf(5, 0, 10)).toBe(50);
    expect(percentOf(1, 0, 3)).toBe(33.33);
    expect(percentOf(15, 10, 20)).toBe(50);
  });

  it("clamps, and treats a collapsed or inverted range as empty", () => {
    expect(percentOf(150, 0, 100)).toBe(100);
    expect(percentOf(-5, 0, 100)).toBe(0);
    expect(percentOf(0, 10, 0)).toBe(0);
    expect(percentOf(5, 10, 0)).toBe(0);
    expect(percentOf(Number.NaN, 0, 100)).toBe(0);
  });
});
