import { describe, expect, it } from "vite-plus/test";
import {
  clampNumber,
  decimalsOf,
  formatNumber,
  formatNumberRange,
  formatPercent,
  formatRatio,
  formatSignificant,
  normalizeNumber,
  parseNumber,
  percentOf,
  roundNumber,
  snapNumber,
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

describe("formatSignificant", () => {
  it("keeps the digits that carry the value, at any magnitude", () => {
    expect(formatSignificant(0.000123456, 3, { locale: "en-US" })).toBe("0.000123");
    expect(formatSignificant(1234567, 3, { locale: "en-US" })).toBe("1,230,000");
    expect(formatSignificant(1234.5, 2, { locale: "en-US" })).toBe("1,200");
    expect(formatSignificant(5, 3, { locale: "en-US" })).toBe("5");
  });

  it("clamps the digit count to what Intl accepts, and has an answer for a bad one", () => {
    expect(formatSignificant(1.2345, 0, { locale: "en-US" })).toBe("1");
    expect(formatSignificant(1.2345, 30, { locale: "en-US" })).toBe("1.2345");
    expect(formatSignificant(1.2345, Number.NaN, { locale: "en-US" })).toBe("1.23");
  });

  it("takes the fallback for a value with no rendering", () => {
    expect(formatSignificant(Number.NaN, 3, { fallback: "n/a" })).toBe("n/a");
    expect(formatSignificant(Number.POSITIVE_INFINITY, 3, { locale: "en-US" })).toBe("Infinity");
  });
});

describe("formatNumberRange", () => {
  it("writes what both ends share only once", () => {
    expect(formatNumberRange(5, 10, { locale: "en-US" })).toBe("5\u201310");
    const currency = formatNumberRange(5, 10, {
      locale: "en-US",
      style: "currency",
      currency: "USD",
    });
    expect(currency).toContain("$5");
    expect(currency).toContain("$10");
  });

  it("has an answer for a non-finite end and a bad locale", () => {
    expect(formatNumberRange(1, Number.NaN)).toBe("");
    expect(formatNumberRange(1, Number.NaN, { fallback: "n/a" })).toBe("n/a");
    expect(formatNumberRange(1, 2, { locale: "not a locale" })).toBe("1 \u2013 2");
  });
});

describe("formatPercent and formatRatio", () => {
  it("writes the 0..1 fraction Intl's percent style takes", () => {
    expect(formatPercent(0.425, { locale: "en-US" })).toBe("43%");
    expect(formatPercent(0.42, { locale: "en-US", maximumFractionDigits: 1 })).toBe("42%");
    expect(formatPercent(0.125, { locale: "en-US", maximumFractionDigits: 1 })).toBe("12.5%");
    expect(formatPercent(0, { locale: "en-US" })).toBe("0%");
    expect(formatPercent(Number.NaN, { fallback: "n/a" })).toBe("n/a");
  });

  it("writes a ratio with locale-formatted numbers", () => {
    expect(formatRatio(3, 4, { locale: "en-US" })).toBe("3:4");
    expect(formatRatio(1200, 1, { locale: "en-US" })).toBe("1,200:1");
    expect(formatRatio(1.5, 3, { locale: "en-US" })).toBe("1.5:3");
    expect(formatRatio(Number.NaN, 3)).toBe("");
    expect(formatRatio(1, Number.NaN, { fallback: "n/a" })).toBe("n/a");
  });
});

describe("snapNumber", () => {
  it("lands on the nearest step point", () => {
    expect(snapNumber(7, 5)).toBe(5);
    expect(snapNumber(8, 5)).toBe(10);
    expect(snapNumber(12, 5)).toBe(10);
    expect(snapNumber(0.3, 0.1)).toBe(0.3);
    // 0.15 lands below the tie in binary: the stored value is nearer 0.1 than
    // 0.2, and a snap that computed in decimal would give 0.2 and disagree.
    expect(snapNumber(0.15, 0.1)).toBe(0.1);
    expect(snapNumber(0.16, 0.1)).toBe(0.2);
    expect(snapNumber(-8, 5)).toBe(-10);
    expect(snapNumber(1e300, 1e299)).toBe(1e300);
  });

  it("anchors the grid at the base rather than at zero", () => {
    // A range from 5 with a step of 3 steps 5, 8, 11 — a zero-anchored grid would
    // give 6, 9, 12 and disagree with the control's own minimum.
    expect(snapNumber(6, 3, 5)).toBe(5);
    expect(snapNumber(7, 3, 5)).toBe(8);
    expect(snapNumber(21, 3, 5)).toBe(20);
    expect(snapNumber(0, 1, 0.5)).toBe(0.5);
  });

  it("clamps to the bounds that exist, before and after the snap", () => {
    expect(snapNumber(13, 5, 0, 0, 12)).toBe(10);
    expect(snapNumber(2, 5, 0, 3)).toBe(5);
    expect(snapNumber(7, 5, 0, undefined, 6)).toBe(5);
    expect(snapNumber(7, 5, 0, 0, 0)).toBe(0);
  });

  it("is total about a step that cannot step", () => {
    expect(snapNumber(7, 0)).toBe(7);
    expect(snapNumber(7, -5, 0, 0, 3)).toBe(3);
    expect(Number.isNaN(snapNumber(Number.NaN, 5))).toBe(true);
    expect(snapNumber(7, Number.POSITIVE_INFINITY)).toBe(7);
  });
});

describe("normalizeNumber", () => {
  it("clamps, snaps and rounds in the order that keeps the bounds true", () => {
    expect(normalizeNumber(15, { max: 10 })).toBe(10);
    expect(normalizeNumber(-1, { min: 0 })).toBe(0);
    expect(normalizeNumber(1.23456, { places: 2 })).toBe(1.23);
    expect(normalizeNumber(1.3, { step: 0.25, min: 0, max: 2 })).toBe(1.25);
    expect(normalizeNumber(0.30000000000000004, { step: 0.1 })).toBe(0.3);
    // Rounding after a clamp would come back above the maximum: 9.999 with one
    // place is 10, so the final clamp is what makes 9.99 the answer.
    expect(normalizeNumber(9.999, { max: 9.99, places: 1 })).toBe(9.99);
  });

  it("has nothing to snap to without a step, and passes non-finite values through", () => {
    expect(normalizeNumber(7.5)).toBe(7.5);
    expect(normalizeNumber(7.5, { places: 0 })).toBe(8);
    expect(Number.isNaN(normalizeNumber(Number.NaN, { min: 0, max: 10 }))).toBe(true);
    expect(normalizeNumber(Number.POSITIVE_INFINITY, { max: 10 })).toBe(10);
  });

  it("takes the precision of the step's own grid", () => {
    expect(normalizeNumber(0.5, { step: 0.25 })).toBe(0.5);
    expect(normalizeNumber(5.5, { step: 0.25, base: 5 })).toBe(5.5);
    expect(normalizeNumber(5.3, { step: 0.25, base: 5, places: 0 })).toBe(5);
    // 5.49 snaps to 5.5, and half rounds up at zero places.
    expect(normalizeNumber(5.49, { step: 0.25, base: 5, places: 0 })).toBe(6);
  });
});

describe("parseNumber with a locale", () => {
  it("reads the group and decimal separators the locale writes", () => {
    expect(parseNumber("1.234,56", { locale: "de-DE" })).toBe(1234.56);
    expect(parseNumber("1,234.56", { locale: "en-US" })).toBe(1234.56);
    expect(parseNumber("1 234,5", { locale: "de-DE" })).toBe(1234.5);
    expect(parseNumber("0,5", { locale: "fr-FR" })).toBe(0.5);
    expect(parseNumber("1\u00a0234,5", { locale: "fr-FR" })).toBe(1234.5);
  });

  it("treats the separator the locale groups with as grouping, not a fraction", () => {
    // In English "1,5" can only be a malformed grouping, never one and a half.
    expect(parseNumber("1,5", { locale: "en-US" })).toBe(15);
    expect(parseNumber("1.5", { locale: "de-DE" })).toBe(1.5);
  });

  it("still clamps, still falls back, and gives the same answer twice", () => {
    expect(parseNumber("1.234,56", { locale: "de-DE", max: 1000 })).toBe(1000);
    expect(parseNumber("", { locale: "de-DE", fallback: 0 })).toBe(0);
    expect(parseNumber("abc", { locale: "de-DE" })).toBeUndefined();
    expect(parseNumber("1.234,56", { locale: "de-DE" })).toBe(
      parseNumber("1.234,56", { locale: "de-DE" }),
    );
  });

  it("falls back to the positional rule for a tag Intl refuses", () => {
    expect(parseNumber("1.234,56", { locale: "not a locale" })).toBe(1234.56);
    expect(parseNumber("1 234,5", { locale: "not a locale" })).toBe(1234.5);
  });

  it("uses the runtime's default separators for a well-formed tag it does not know", () => {
    // ICU resolves an unknown language to the default locale rather than failing,
    // so the separators are the default ones and "1.234,56" is not German.
    expect(parseNumber("1.234,56", { locale: "zz-ZZ" })).toBe(1.23456);
  });
});
