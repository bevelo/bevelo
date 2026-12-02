import { describe, expect, it } from "vite-plus/test";
import {
  gaugeClamp,
  gaugePercent,
  gaugeRegions,
  gaugeState,
  gaugeValueText,
  indeterminateValue,
} from "../src/foundation/gauge";

describe("gaugeValueText", () => {
  it("leaves the primitive's default when the host asks for nothing custom", () => {
    expect(gaugeValueText(40, {})).toBeUndefined();
    expect(gaugeValueText(40, { locale: "de-DE" })).toBeUndefined();
    expect(gaugeValueText(undefined, { format: { style: "percent" } })).toBeUndefined();
  });

  it("prefers fixed text over a formatter, even while indeterminate", () => {
    expect(gaugeValueText(40, { valueText: "Almost", format: () => "x" })).toBe("Almost");
    expect(gaugeValueText(undefined, { valueText: "Waiting" })).toBe("Waiting");
  });

  it("formats with Intl options and a locale, or the host's function", () => {
    expect(gaugeValueText(1234.5, { format: { maximumFractionDigits: 1 }, locale: "de-DE" })).toBe("1.234,5");
    expect(gaugeValueText(45, { format: (minutes) => `${60 - minutes} min left` })).toBe("15 min left");
  });

  it("hands getValueLabel the range, the formatted value and the clamped share", () => {
    const calls: unknown[] = [];
    const text = gaugeValueText(3, {
      max: 12,
      getValueLabel: (value, details) => {
        calls.push([value, details]);
        return `${value} of ${details.max} files, ${details.formatted}`;
      },
    });
    expect(text).toBe("3 of 12 files, 3");
    expect(calls).toEqual([[3, { min: 0, max: 12, formatted: "3", percent: 25 }]]);
    expect(gaugeValueText(200, { getValueLabel: (_value, details) => String(details.percent) })).toBe("100");
  });
});

describe("gaugePercent", () => {
  it("maps a value onto its share of the range, rounded to two decimals", () => {
    expect(gaugePercent(50, 0, 100)).toBe(50);
    expect(gaugePercent(1, 0, 3)).toBe(33.33);
    expect(gaugePercent(15, 10, 20)).toBe(50);
  });

  it("clamps, and treats a collapsed range as empty", () => {
    expect(gaugePercent(150, 0, 100)).toBe(100);
    expect(gaugePercent(-5, 0, 100)).toBe(0);
    expect(gaugePercent(0, 10, 0)).toBe(0);
    expect(gaugePercent(5, 10, 0)).toBe(0);
    expect(gaugePercent(Number.NaN, 0, 100)).toBe(0);
  });
});

describe("gaugeRegions", () => {
  it("defaults low to min, high to max and optimum to the middle", () => {
    expect(gaugeRegions({ min: 0, max: 100 })).toEqual({
      min: 0,
      max: 100,
      low: 0,
      high: 100,
      optimum: 50,
    });
  });

  it("clamps thresholds into the range", () => {
    expect(gaugeRegions({ min: 0, max: 100, low: -10, high: 300 })).toEqual({
      min: 0,
      max: 100,
      low: 0,
      high: 100,
      optimum: 50,
    });
    expect(gaugeRegions({ min: 10, max: 20, low: 12, high: 18, optimum: 30 }).optimum).toBe(20);
  });

  it("orders low and high that a host supplied the wrong way round", () => {
    expect(gaugeRegions({ min: 0, max: 100, low: 80, high: 20 })).toMatchObject({
      low: 20,
      high: 80,
      optimum: 50,
    });
  });

  it("uses the middle of the ordered thresholds, not of the raw values", () => {
    expect(gaugeRegions({ min: 0, max: 100, low: 80, high: 20, optimum: 90 }).optimum).toBe(90);
    expect(gaugeRegions({ min: 0, max: 100, low: 80, high: 20 }).optimum).toBe(50);
  });

  it("normalises a non-finite or inverted range", () => {
    expect(gaugeRegions({ min: 10, max: 20, low: Number.NaN, high: Number.NaN })).toEqual({
      min: 10,
      max: 20,
      low: 10,
      high: 20,
      optimum: 15,
    });
    expect(gaugeRegions({ min: 20, max: 10 }).max).toBe(20);
  });
});

describe("gaugeClamp", () => {
  it("clamps into the range", () => {
    expect(gaugeClamp(150, 0, 100)).toBe(100);
    expect(gaugeClamp(-5, 0, 100)).toBe(0);
    expect(gaugeClamp(50, 0, 100)).toBe(50);
  });

  it("collapses to min when the range is empty or inverted", () => {
    expect(gaugeClamp(5, 10, 10)).toBe(10);
    expect(gaugeClamp(5, 10, 0)).toBe(10);
    expect(gaugeClamp(-5, 10, 0)).toBe(10);
  });
});

describe("gaugeState", () => {
  it("prefers the low region when the optimum is below low", () => {
    const base = { min: 0, max: 100, low: 30, high: 70, optimum: 10 } as const;
    expect(gaugeState({ ...base, value: 10 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 29.9 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 30 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 50 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 70 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 71 })).toBe("critical");
    expect(gaugeState({ ...base, value: 90 })).toBe("critical");
  });

  it("prefers the high region when the optimum is above high", () => {
    const base = { min: 0, max: 100, low: 30, high: 70, optimum: 90 } as const;
    expect(gaugeState({ ...base, value: 90 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 71 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 70 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 50 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 30 })).toBe("suboptimal");
    expect(gaugeState({ ...base, value: 29 })).toBe("critical");
    expect(gaugeState({ ...base, value: 10 })).toBe("critical");
  });

  it("prefers the middle region when the optimum is between the thresholds", () => {
    const base = { min: 0, max: 100, low: 30, high: 70, optimum: 50 } as const;
    expect(gaugeState({ ...base, value: 50 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 30 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 70 })).toBe("optimal");
    expect(gaugeState({ ...base, value: 20 })).toBe("critical");
    expect(gaugeState({ ...base, value: 80 })).toBe("critical");
  });

  it("clamps the value before deciding, so an out-of-range value still has a state", () => {
    expect(gaugeState({ min: 0, max: 100, low: 30, high: 70, optimum: 50, value: 150 })).toBe(
      "critical",
    );
    expect(gaugeState({ min: 0, max: 100, low: 30, high: 70, optimum: 50, value: -10 })).toBe(
      "critical",
    );
    expect(gaugeState({ min: 0, max: 100, low: 30, high: 70, optimum: 50, value: Number.NaN })).toBe(
      "critical",
    );
  });

  it("defaults a meter with no thresholds to optimal everywhere", () => {
    for (const value of [0, 1, 50, 99, 100]) {
      expect(gaugeState({ min: 0, max: 100, value })).toBe("optimal");
    }
  });
});

describe("indeterminateValue", () => {
  it("is the phase of a repeating cycle as a percentage", () => {
    expect(indeterminateValue(0, 1000)).toBe(0);
    expect(indeterminateValue(500, 1000)).toBe(50);
    expect(indeterminateValue(1500, 1000)).toBe(50);
    expect(indeterminateValue(250, 1000)).toBe(25);
    expect(indeterminateValue(999, 1000)).toBeCloseTo(99.9, 5);
  });

  it("wraps a negative time instead of reporting a negative phase", () => {
    expect(indeterminateValue(-250, 1000)).toBe(75);
  });

  it("has no phase without a usable duration", () => {
    expect(indeterminateValue(500, 0)).toBe(0);
    expect(indeterminateValue(500, -1000)).toBe(0);
    expect(indeterminateValue(500, Number.NaN)).toBe(0);
    expect(indeterminateValue(Number.NaN, 1000)).toBe(0);
    expect(indeterminateValue(Number.POSITIVE_INFINITY, 1000)).toBe(0);
  });
});
